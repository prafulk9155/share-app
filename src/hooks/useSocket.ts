"use client";

import { useContext } from "react";
import { SocketContext } from "@/components/providers/socket-provider";

/** The shared Socket.IO client and its connection status. */
export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) throw new Error("useSocket must be used inside SocketProvider");
  return context;
}
