"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSocket } from "./useSocket";
import type {
  ScreenShareIncomingPayload,
  ScreenShareResponsePayload,
  ScreenShareSignalPayload,
  ScreenShareStopPayload,
} from "@/types/socket";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ],
  iceCandidatePoolSize: 10,
};

export type ScreenShareRole = "idle" | "sharer" | "viewer";
export type ScreenShareStatus = "idle" | "requesting" | "incoming" | "connecting" | "connected" | "ended";

export function useScreenShare(conversationId: string, peerName: string) {
  const { socket } = useSocket();

  const [role, setRole] = useState<ScreenShareRole>("idle");
  const [status, setStatus] = useState<ScreenShareStatus>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [incomingFrom, setIncomingFrom] = useState<{ userId: string; name?: string } | null>(null);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const iceCandidatesQueue = useRef<RTCIceCandidateInit[]>([]);

  const cleanup = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    iceCandidatesQueue.current = [];
    setStream(null);
    setRole("idle");
    setStatus("idle");
    setIncomingFrom(null);
  }, []);

  const stopSharing = useCallback(() => {
    socket.emit("screenshare:stop", { conversationId });
    cleanup();
  }, [conversationId, cleanup, socket]);

  const toggleAudio = useCallback(() => {
    if (!streamRef.current) return;
    const audioTracks = streamRef.current.getAudioTracks();
    if (audioTracks.length === 0) return;
    const nextState = !audioTracks[0].enabled;
    audioTracks.forEach((track) => {
      track.enabled = nextState;
    });
    setIsAudioMuted(!nextState);
  }, []);

  // Sets up RTCPeerConnection with all event handlers (including ontrack)
  const createPeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
    }
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const candidatePayload = event.candidate.toJSON
          ? event.candidate.toJSON()
          : {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
            };

        socket.emit("screenshare:signal", {
          conversationId,
          signal: {
            type: "candidate",
            candidate: candidatePayload,
          },
        });
      }
    };

    // Receiver handles incoming tracks reliably
    pc.ontrack = (event) => {
      let targetStream = streamRef.current;
      if (event.streams && event.streams[0]) {
        targetStream = event.streams[0];
      } else {
        if (!targetStream) {
          targetStream = new MediaStream();
        }
        targetStream.addTrack(event.track);
      }

      event.track.onunmute = () => {
        if (targetStream) {
          setStream(new MediaStream(targetStream.getTracks()));
        }
      };

      streamRef.current = targetStream;
      // Always pass a new MediaStream instance so React state change is detected
      setStream(new MediaStream(targetStream.getTracks()));
      setStatus("connected");
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatus("connected");
      } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        toast.info("Screen share disconnected");
        cleanup();
      }
    };

    return pc;
  }, [conversationId, cleanup, socket]);

  const drainCandidateQueue = useCallback(async (pc: RTCPeerConnection) => {
    while (iceCandidatesQueue.current.length > 0) {
      const candidate = iceCandidatesQueue.current.shift();
      if (candidate) {
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          // ignore stale candidate error
        }
      }
    }
  }, []);

  const startSharing = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("Screen sharing is not supported in this browser");
      return;
    }

    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: "monitor",
          frameRate: { max: 30 },
        } as MediaTrackConstraints,
        audio: true,
      });

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setRole("sharer");
      setStatus("requesting");

      // Auto-stop when browser's native "Stop sharing" button is clicked
      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopSharing();
        };
      }

      socket.emit("screenshare:request", { conversationId }, (res) => {
        if (!res.ok) {
          toast.error(res.error?.message ?? "Couldn't send screen share request");
          cleanup();
        }
      });
    } catch (err) {
      if (err instanceof Error && err.name !== "NotAllowedError") {
        toast.error("Failed to start screen share");
      }
      cleanup();
    }
  }, [conversationId, cleanup, socket, stopSharing]);

  const acceptShare = useCallback(async () => {
    setRole("viewer");
    setStatus("connecting");
    setIncomingFrom(null);

    // Initialize peer connection with ontrack handler before signaling accept
    createPeerConnection();

    socket.emit("screenshare:accept", { conversationId });
  }, [conversationId, createPeerConnection, socket]);

  const rejectShare = useCallback(() => {
    socket.emit("screenshare:reject", { conversationId });
    cleanup();
  }, [conversationId, cleanup, socket]);

  // Socket event listeners
  useEffect(() => {
    const onIncoming = (payload: ScreenShareIncomingPayload) => {
      if (payload.conversationId !== conversationId) return;
      setIncomingFrom({ userId: payload.fromUserId, name: payload.fromName });
      setRole("viewer");
      setStatus("incoming");
    };

    const onResponse = async (payload: ScreenShareResponsePayload) => {
      if (payload.conversationId !== conversationId) return;
      if (!payload.accepted) {
        toast.info(`${peerName} declined the screen share`);
        cleanup();
        return;
      }

      // Sharer creates peer connection and sends offer
      setStatus("connecting");
      const pc = createPeerConnection();

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, streamRef.current!);
        });
      }

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit("screenshare:signal", {
          conversationId,
          signal: {
            type: "offer",
            sdp: { type: offer.type, sdp: offer.sdp },
          },
        });
      } catch {
        toast.error("Failed to establish screen share connection");
        cleanup();
      }
    };

    const onSignal = async (payload: ScreenShareSignalPayload) => {
      if (payload.conversationId !== conversationId) return;
      const { signal } = payload;
      let pc = pcRef.current;

      if (signal.type === "offer") {
        if (!pc) pc = createPeerConnection();
        try {
          const sdpInit: RTCSessionDescriptionInit =
            typeof signal.sdp === "string"
              ? { type: "offer", sdp: signal.sdp }
              : (signal.sdp as RTCSessionDescriptionInit);

          await pc.setRemoteDescription(sdpInit);
          await drainCandidateQueue(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("screenshare:signal", {
            conversationId,
            signal: {
              type: "answer",
              sdp: { type: answer.type, sdp: answer.sdp },
            },
          });
        } catch {
          cleanup();
        }
      } else if (signal.type === "answer") {
        if (!pc) return;
        try {
          const sdpInit: RTCSessionDescriptionInit =
            typeof signal.sdp === "string"
              ? { type: "answer", sdp: signal.sdp }
              : (signal.sdp as RTCSessionDescriptionInit);

          await pc.setRemoteDescription(sdpInit);
          await drainCandidateQueue(pc);
          setStatus("connected");
        } catch {
          cleanup();
        }
      } else if (signal.type === "candidate") {
        if (signal.candidate) {
          const candidateInit = signal.candidate as RTCIceCandidateInit;
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(candidateInit);
            } catch {
              // ignore duplicate candidate
            }
          } else {
            iceCandidatesQueue.current.push(candidateInit);
          }
        }
      }
    };

    const onStop = (payload: ScreenShareStopPayload) => {
      if (payload.conversationId !== conversationId) return;
      toast.info("Screen share ended");
      cleanup();
    };

    socket.on("screenshare:incoming", onIncoming);
    socket.on("screenshare:response", onResponse);
    socket.on("screenshare:signal", onSignal);
    socket.on("screenshare:stop", onStop);

    return () => {
      socket.off("screenshare:incoming", onIncoming);
      socket.off("screenshare:response", onResponse);
      socket.off("screenshare:signal", onSignal);
      socket.off("screenshare:stop", onStop);
    };
  }, [conversationId, createPeerConnection, drainCandidateQueue, peerName, cleanup, socket]);

  // Clean up when unmounting or changing conversation
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return {
    role,
    status,
    stream,
    incomingFrom,
    isAudioMuted,
    isMinimized,
    setIsMinimized,
    startSharing,
    acceptShare,
    rejectShare,
    stopSharing,
    toggleAudio,
  };
}
