import type {
  PinnedNotePresence,
  Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";
import {
  authorizeDeposit,
  compose,
  confirm,
  coverFreeTokens,
  DepositStepNotDueError,
  depositToSign,
  insertDeposit,
  moveDepositAmount,
  read,
  replaceStepInterval,
  reviseFreeTokens,
  runDueSteps,
  submitNextStep,
  type PlanStore,
  type StepPlace,
  type TransactInvocation,
} from "@arcanetech/privacy-sdk-automatization-service";
import { Injectable } from "@nestjs/common";
import type { DataSource } from "typeorm";
import type { Environment } from "../config/environment.js";
import { createStandPorts, type StandPorts } from "./adapters/stand-ports.js";
import { readNoteSalt, rotateNoteSalt } from "./persistence/note-salt.js";
import {
  createTypeOrmPlanStore,
  wipePlans,
} from "./persistence/typeorm-plan-store.js";
import { SigningJobs, type SigningJob } from "./signing-jobs.js";

export interface DepositInvocation extends TransactInvocation {
  readonly authEntries: readonly string[];
}

@Injectable()
export class PlansService {
  private readonly floor: bigint;
  private readonly interval: bigint;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly signingJobs = new SigningJobs();

  constructor(
    private readonly environment: Environment,
    private readonly dataSource: DataSource,
    private readonly store: PlanStore,
    private ports: StandPorts,
  ) {
    this.floor = BigInt(environment.FREE_TOKEN_FLOOR);
    this.interval = BigInt(environment.STANDARD_INTERVAL);
  }

  static async postgres(
    environment: Environment,
    dataSource: DataSource,
  ): Promise<PlansService> {
    const store = createTypeOrmPlanStore(dataSource);
    const ports = await createStandPorts(
      environment,
      store,
      await readNoteSalt(dataSource),
    );
    return new PlansService(environment, dataSource, store, ports);
  }

  compose(
    recipients: readonly { account: string; amount: bigint }[],
  ): Promise<Plan> {
    return this.coverQuotedFees(
      compose(
        {
          recipients,
          freeTokenFloor: this.floor,
          standardInterval: this.interval,
        },
        this.ports.notes,
      ),
    );
  }

  coverQuotedFees(plan: Plan): Promise<Plan> {
    return coverFreeTokens(plan, this.ports.confirm.feeQuotes, {
      freeTokenFloor: this.floor,
      notes: this.ports.notes,
    });
  }

  reviseFreeTokens(
    plan: Plan,
    place: StepPlace,
    freeTokens: bigint,
  ): Promise<Plan> {
    return this.coverQuotedFees(
      reviseFreeTokens(plan, place, freeTokens, {
        freeTokenFloor: this.floor,
        notes: this.ports.notes,
      }),
    );
  }

  insertDeposit(plan: Plan, rowIndex: number): Promise<Plan> {
    return this.coverQuotedFees(
      insertDeposit(plan, rowIndex, {
        freeTokenFloor: this.floor,
        standardInterval: this.interval,
        notes: this.ports.notes,
      }),
    );
  }

  moveDepositAmount(
    plan: Plan,
    move: { fromRowIndex: number; toRowIndex: number; amount: bigint },
  ): Promise<Plan> {
    return this.coverQuotedFees(
      moveDepositAmount(plan, move, this.ports.notes),
    );
  }

  replaceStepInterval(plan: Plan, place: StepPlace, interval: bigint): Plan {
    return replaceStepInterval(plan, place, interval);
  }

  confirmPlan(
    plan: Plan,
    sorobanAuthorization: string,
    depositor = "",
  ): Promise<{ id: string }> {
    return this.serial(async () => {
      this.ports.setDepositor(depositor);
      const { invocation } = await depositToSign(plan, this.ports.signing);
      const id = await confirm(
        plan,
        { invocation, sorobanAuthorization },
        this.ports.confirm,
      );
      return { id };
    });
  }

  readPlan(id: string): Promise<Plan> {
    return read(id, this.store);
  }

  beginInitialSigning(plan: Plan, depositor = ""): string {
    return this.track(() => this.signingFor(plan, depositor));
  }

  beginDepositSigning(id: string, depositor = ""): string {
    const pending = this.signingJobs.pendingDeposit(id, depositor);
    if (pending !== undefined) {
      return pending;
    }
    const jobId = this.track(() => this.dueSigning(id, depositor));
    this.signingJobs.rememberDeposit(id, depositor, jobId);
    return jobId;
  }

  signingJob(id: string): SigningJob | undefined {
    return this.signingJobs.read(id);
  }

  authorize(
    id: string,
    sorobanAuthorization: string,
    depositor = "",
  ): Promise<void> {
    return this.serial(async () => {
      const invocation = await this.dueSigning(id, depositor);
      if (invocation === undefined) {
        throw new Error("No Deposit is waiting for a signature");
      }
      await authorizeDeposit(
        id,
        {
          invocation: {
            root: invocation.root,
            pinnedOutputCommitments: invocation.pinnedOutputCommitments,
          },
          sorobanAuthorization,
        },
        this.ports.steps,
      );
    });
  }

  submitNext(id: string): Promise<void> {
    return this.serial(() => submitNextStep(id, this.ports.steps));
  }

  runDue(): Promise<void> {
    return this.serial(() => runDueSteps(this.ports.steps));
  }

  reset(): Promise<void> {
    return this.serial(async () => {
      await wipePlans(this.dataSource);
      this.ports.clear();
      const salt = await rotateNoteSalt(this.dataSource);
      this.ports = await createStandPorts(this.environment, this.store, salt);
    });
  }

  async presence(id: string): Promise<PinnedNotePresence> {
    await this.readPlan(id);
    return this.ports.steps.presence.report();
  }

  private async signingFor(
    plan: Plan | string,
    depositor: string,
  ): Promise<DepositInvocation> {
    this.ports.setDepositor(depositor);
    const { invocation, authEntries } = await depositToSign(
      plan,
      this.ports.signing,
    );
    return { ...invocation, authEntries };
  }

  private async dueSigning(
    id: string,
    depositor: string,
  ): Promise<DepositInvocation | undefined> {
    try {
      return await this.signingFor(id, depositor);
    } catch (error) {
      if (error instanceof DepositStepNotDueError) {
        return undefined;
      }
      throw error;
    }
  }

  private track(
    work: () => Promise<DepositInvocation | undefined>,
  ): string {
    const id = this.signingJobs.create();
    void this.serial(work)
      .then((invocation) => {
        this.signingJobs.finish(id, invocation);
      })
      .catch((error: unknown) => {
        this.signingJobs.fail(id, this.failureReason(error));
      });
    return id;
  }

  private failureReason(error: unknown): string {
    const message = error instanceof Error ? error.message : "Proof failed";
    return message.includes(this.environment.SERVICE_SCALAR)
      ? "Request failed"
      : message;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(
      () => this.ports.ready.then(work),
      () => this.ports.ready.then(work),
    );
    this.queue = next.catch(() => undefined);
    return next;
  }
}
