import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { decodeCursor, encodeCursor } from "@/lib/cursor";
import { ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError } from "@/lib/errors";
import { createThumbnail, inspectImage } from "@/lib/files/image";
import { FileValidationError, validateUpload } from "@/lib/files/validation";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { realtime, rooms } from "@/lib/socket/emitter";
import { getStorage } from "@/lib/storage";
import { POST_MAX_LENGTH, type PostImage } from "@/models/Post";
import { blockRepository } from "@/repositories/block.repository";
import { postRepository, type PostRecord } from "@/repositories/post.repository";
import { userRepository } from "@/repositories/user.repository";
import type { Paginated, PostDTO } from "@/types";
import { userService } from "./user.service";

const POST_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const FEED_PAGE_SIZE = 20;

function imageUrl(postId: Types.ObjectId | string, variant?: "thumb"): string {
  return `/api/posts/${postId.toString()}/image${variant ? "?variant=thumb" : ""}`;
}

/** Users whose posts the viewer must not see: blocks in either direction. */
async function hiddenAuthors(viewerId: string): Promise<Types.ObjectId[]> {
  const [blockedMe, blockedByMe] = await Promise.all([
    blockRepository.blockerIdsOf(viewerId),
    blockRepository.listBlockedBy(viewerId).then((blocks) => blocks.map((b) => b.blockedId)),
  ]);
  return [...blockedMe, ...blockedByMe];
}

export const postService = {
  /** Only users with a verified email can publish. */
  async create(authorId: string, input: { content: string; image?: { buffer: Buffer; name: string } | null }): Promise<PostDTO> {
    const author = await userRepository.findById(authorId);
    if (!author) throw new NotFoundError("User not found", "USER_NOT_FOUND");
    if (!author.emailVerifiedAt) throw new ForbiddenError("Verify your email address to post", "EMAIL_NOT_VERIFIED");
    await enforceRateLimit("post", authorId, "You're posting too often. Try again later.");

    const content = input.content.trim();
    if (content.length > POST_MAX_LENGTH) throw new ValidationError(`Posts are limited to ${POST_MAX_LENGTH} characters`);
    if (!content && !input.image) throw new ValidationError("Write something or add a photo");

    let image: PostImage | null = null;
    if (input.image) {
      let validated;
      try {
        validated = await validateUpload(input.image.buffer, input.image.name, POST_IMAGE_MAX_BYTES);
      } catch (err) {
        if (err instanceof FileValidationError) {
          if (err.reason === "too_large") throw new PayloadTooLargeError(err.message, "FILE_TOO_LARGE");
          throw new ValidationError(err.message, undefined, "UNSUPPORTED_FILE_TYPE");
        }
        throw err;
      }
      const info = validated.kind === "image" ? await inspectImage(input.image.buffer) : null;
      if (!info) throw new ValidationError("Posts accept JPEG, PNG, GIF, WebP or AVIF images", undefined, "UNSUPPORTED_FILE_TYPE");

      const storage = getStorage();
      const base = `posts/${authorId}/${randomBytes(16).toString("hex")}`;
      const thumb = await createThumbnail(input.image.buffer);
      image = {
        key: `${base}.${validated.extension}`,
        thumbKey: `${base}.thumb.webp`,
        mimeType: validated.mimeType,
        size: input.image.buffer.length,
        width: info.width,
        height: info.height,
      };
      await storage.upload(image.thumbKey, thumb.data, { contentType: "image/webp" });
      await storage.upload(image.key, input.image.buffer, { contentType: validated.mimeType });
    }

    const post = await postRepository.create({ authorId: author._id, content, image });
    realtime.toRoom(rooms.feed, "post:new", { postId: post._id.toString(), authorId });
    logger.info({ event: "post.created", postId: post._id.toString(), userId: authorId, hasImage: Boolean(image) }, "post created");
    const [dto] = await this.toDTOs(authorId, [post]);
    return dto!;
  },

  async feed(viewerId: string, rawCursor?: string | null, limit = FEED_PAGE_SIZE): Promise<Paginated<PostDTO>> {
    const posts = await postRepository.listFeed(decodeCursor(rawCursor), limit + 1, await hiddenAuthors(viewerId));
    const page = posts.slice(0, limit);
    const last = page.at(-1);
    return {
      items: await this.toDTOs(viewerId, page),
      nextCursor: posts.length > limit && last ? encodeCursor(new Date(last.createdAt), last._id) : null,
    };
  },

  /** A single post as the viewer may see it (404 across blocks). */
  async get(viewerId: string, postId: string): Promise<PostDTO> {
    const post = await this.requireVisible(viewerId, postId);
    const [dto] = await this.toDTOs(viewerId, [post]);
    return dto!;
  },

  async requireVisible(viewerId: string, postId: string): Promise<PostRecord> {
    const post = Types.ObjectId.isValid(postId) ? await postRepository.findById(postId) : null;
    if (!post) throw new NotFoundError("Post not found", "POST_NOT_FOUND");
    if (post.authorId.toString() !== viewerId) {
      const relation = await blockRepository.relation(viewerId, post.authorId);
      if (relation.blockedByMe || relation.blockedMe) throw new NotFoundError("Post not found", "POST_NOT_FOUND");
    }
    return post;
  },

  async delete(viewerId: string, postId: string): Promise<void> {
    const post = await this.requireVisible(viewerId, postId);
    if (post.authorId.toString() !== viewerId) throw new ForbiddenError("You can only delete your own posts");
    await postRepository.deleteById(post._id);
    if (post.image) {
      const storage = getStorage();
      await Promise.all([post.image.key, post.image.thumbKey].map((key) => storage.delete(key).catch(() => undefined)));
    }
    realtime.toRoom(rooms.feed, "post:deleted", { postId });
    logger.info({ event: "post.deleted", postId, userId: viewerId }, "post deleted");
  },

  async imageUrl(viewerId: string, postId: string, variant?: "thumb"): Promise<string> {
    const post = await this.requireVisible(viewerId, postId);
    if (!post.image) throw new NotFoundError("Image not found");
    return getStorage().generateSignedUrl(variant ? post.image.thumbKey : post.image.key, {
      expiresIn: 60 * 60,
      contentType: variant ? "image/webp" : post.image.mimeType,
      disposition: "inline",
      filename: `post-${postId}${variant ? ".webp" : ""}`,
    });
  },

  async toDTOs(viewerId: string, posts: PostRecord[]): Promise<PostDTO[]> {
    if (posts.length === 0) return [];
    const authors = await userRepository.findByIds([...new Set(posts.map((p) => p.authorId.toString()))]);
    const publicAuthors = await userService.toPublicUsers(viewerId, authors);
    const byId = new Map(publicAuthors.map((a) => [a.id, a]));
    return posts.flatMap((post) => {
      const author = byId.get(post.authorId.toString());
      if (!author) return [];
      return [
        {
          id: post._id.toString(),
          author,
          content: post.content,
          image: post.image
            ? {
                url: imageUrl(post._id),
                thumbnailUrl: imageUrl(post._id, "thumb"),
                width: post.image.width ?? null,
                height: post.image.height ?? null,
                size: post.image.size,
              }
            : null,
          createdAt: new Date(post.createdAt).toISOString(),
          canDelete: post.authorId.toString() === viewerId,
        },
      ];
    });
  },
};
