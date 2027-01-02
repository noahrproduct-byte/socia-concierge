"use client";

import { Button } from "@/components/system";
import { replayWelcome } from "./WelcomeStage";

export default function ReplayWelcome() {
  return <Button variant="primary" onClick={replayWelcome}>Play the welcome</Button>;
}
