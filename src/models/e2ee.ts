import { Schema } from "mongoose";
import type { E2EEEnvelope } from "@/types/e2ee";

/** Opaque end-to-end encrypted envelope: the server can store and relay it, never read it. */
export const E2EEEnvelopeSchema = new Schema<E2EEEnvelope>(
  {
    v: { type: Number, required: true },
    iv: { type: String, required: true },
    ct: { type: String, required: true },
    sk: { type: String, required: true },
    rk: { type: String, required: true },
  },
  { _id: false },
);
