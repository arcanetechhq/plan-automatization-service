import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { planToJson } from "@arcanetech/privacy-sdk-automatization-plan";
import type { ProofCommand, ProofReply } from "./proof-protocol.js";

const RESTART_DELAY_MS = 5_000;

interface PendingCall {
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
}

export class ProofHost {
  private worker: ChildProcess;
  private readonly pending = new Map<string, PendingCall>();
  private closed = false;

  constructor() {
    this.worker = this.spawn();
  }

  call(command: ProofCommand): Promise<unknown> {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.send({ id, command: planToJson(command) });
    });
  }

  close(): void {
    this.closed = true;
    this.rejectPending(new Error("Proof worker stopped"));
    this.worker.kill();
  }

  private spawn(): ChildProcess {
    // A worker thread makes web-worker crash: it treats every non-main thread as its own worker and reads workerData.mod.
    const worker = fork(
      fileURLToPath(new URL("./proof-worker.js", import.meta.url)),
      [],
      { stdio: ["inherit", "inherit", "inherit", "ipc"] },
    );
    worker.on("message", (reply: ProofReply) => {
      this.settle(reply);
    });
    worker.on("error", (error) => {
      this.rejectPending(
        error instanceof Error ? error : new Error("Proof failed"),
      );
    });
    worker.on("exit", (code) => {
      if (this.closed || code === 0) {
        return;
      }
      this.rejectPending(new Error("Proof worker stopped"));
      setTimeout(() => {
        if (!this.closed) {
          this.worker = this.spawn();
        }
      }, RESTART_DELAY_MS);
    });
    return worker;
  }

  private settle(reply: ProofReply): void {
    const call = this.pending.get(reply.id);
    if (call === undefined) {
      return;
    }
    this.pending.delete(reply.id);
    if (reply.ok) {
      call.resolve(reply.result ?? null);
      return;
    }
    call.reject(new Error(reply.reason ?? "Proof failed"));
  }

  private rejectPending(error: Error): void {
    for (const call of this.pending.values()) {
      call.reject(error);
    }
    this.pending.clear();
  }
}
