import { randomUUID } from "node:crypto";

export interface StoredInvocation {
  readonly root: string;
  readonly pinnedOutputCommitments: readonly string[];
  readonly authEntries: readonly string[];
}

const JOB_TTL_MS = 30 * 60 * 1000;

export type SigningJob =
  | { readonly status: "pending" }
  | { readonly status: "empty" }
  | { readonly status: "failed"; readonly reason: string }
  | { readonly status: "ready"; readonly invocation: StoredInvocation };

interface StoredJob {
  readonly at: number;
  readonly job: SigningJob;
}

export class SigningJobs {
  private readonly jobs = new Map<string, StoredJob>();
  private readonly depositJobs = new Map<string, string>();

  create(): string {
    const id = randomUUID();
    this.jobs.set(id, { at: Date.now(), job: { status: "pending" } });
    this.prune();
    return id;
  }

  pendingDeposit(planId: string, depositor: string): string | undefined {
    const id = this.depositJobs.get(depositKey(planId, depositor));
    if (id === undefined) {
      return undefined;
    }
    return this.jobs.get(id)?.job.status === "pending" ? id : undefined;
  }

  rememberDeposit(planId: string, depositor: string, jobId: string): void {
    this.depositJobs.set(depositKey(planId, depositor), jobId);
  }

  finish(id: string, invocation: StoredInvocation | undefined): void {
    this.jobs.set(id, {
      at: Date.now(),
      job:
        invocation === undefined
          ? { status: "empty" }
          : { status: "ready", invocation },
    });
  }

  fail(id: string, reason: string): void {
    this.jobs.set(id, { at: Date.now(), job: { status: "failed", reason } });
  }

  read(id: string): SigningJob | undefined {
    return this.jobs.get(id)?.job;
  }

  private prune(): void {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, stored] of this.jobs) {
      if (stored.job.status !== "pending" && stored.at < cutoff) {
        this.jobs.delete(id);
      }
    }
  }
}

function depositKey(planId: string, depositor: string): string {
  return `${planId}\0${depositor}`;
}
