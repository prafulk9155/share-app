import { Schema, model, models, type Model, type Types } from "mongoose";

export const POST_MAX_LENGTH = 2000;

export interface PostImage {
  key: string;
  thumbKey: string;
  mimeType: string;
  size: number;
  width?: number | null;
  height?: number | null;
}

export interface PostDoc {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  image?: PostImage | null;
  createdAt: Date;
  updatedAt: Date;
}

const PostImageSchema = new Schema<PostImage>(
  {
    key: { type: String, required: true },
    thumbKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
  },
  { _id: false },
);

const PostSchema = new Schema<PostDoc>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    content: { type: String, default: "", maxlength: POST_MAX_LENGTH },
    image: { type: PostImageSchema, default: null },
  },
  { timestamps: true },
);

// Feed: newest first (cursor = createdAt + _id).
PostSchema.index({ createdAt: -1, _id: -1 }, { name: "feed" });
// A user's own posts.
PostSchema.index({ authorId: 1, createdAt: -1 }, { name: "author_posts" });

export const PostModel: Model<PostDoc> = (models.Post as Model<PostDoc>) ?? model<PostDoc>("Post", PostSchema);
