import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import { PlansService } from "./plans.service.js";

const RUN_DUE = "plans.run-due";
const HEALTHY_DELAY_MS = 30_000;
const DUE_DELAY_MS = 2_000;
const HOST_ERROR_DELAY_MS = 10 * 60 * 1000;
const RETRY_DELAY_MS = 60_000;

@Injectable()
export class PlansJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlansJob.name);
  private stopped = false;

  constructor(
    private readonly plans: PlansService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    this.arm(HEALTHY_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    this.release();
  }

  private arm(delayMs: number): void {
    const handle = setTimeout(() => {
      this.release();
      void this.tick();
    }, delayMs);
    this.scheduler.addTimeout(RUN_DUE, handle);
  }

  private release(): void {
    if (this.scheduler.doesExist("timeout", RUN_DUE)) {
      this.scheduler.deleteTimeout(RUN_DUE);
    }
  }

  private async tick(): Promise<void> {
    try {
      await this.plans.runDue();
      this.armNext(DUE_DELAY_MS);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "run failed";
      this.logger.error(message);
      this.armNext(
        message.includes("HostError") ? HOST_ERROR_DELAY_MS : RETRY_DELAY_MS,
      );
    }
  }

  private armNext(delayMs: number): void {
    if (!this.stopped) {
      this.arm(delayMs);
    }
  }
}
