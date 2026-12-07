import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PlansService } from "./plans.service.js";

@Injectable()
export class PlansJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlansJob.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(private readonly plans: PlansService) {}

  onModuleInit(): void {
    this.schedule();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
    }
  }

  private schedule(): void {
    this.timer = setTimeout(() => {
      void this.plans
        .runDue()
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : "run failed";
          this.logger.error(message);
        })
        .finally(() => {
          if (!this.stopped) {
            this.schedule();
          }
        });
    }, 2000);
  }
}
