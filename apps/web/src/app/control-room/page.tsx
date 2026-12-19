import { Suspense } from "react";
import { ControlRoom } from "@/components/ControlRoom";

export default function ControlRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#07050f] font-mono text-sm text-violet-200">
          Loading Hardline Control Room...
        </div>
      }
    >
      <ControlRoom />
    </Suspense>
  );
}