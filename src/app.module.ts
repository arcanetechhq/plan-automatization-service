import { Module, type DynamicModule } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import {
  ENVIRONMENT,
  readEnvironment,
  type Environment,
} from "./config/environment.js";
import { connectDatabase } from "./database.js";
import { HealthController } from "./health.controller.js";
import { PlansJob } from "./plans/plans.job.js";
import { PlansController } from "./plans/plans.controller.js";
import { PlansService } from "./plans/plans.service.js";
import { StandController } from "./plans/stand.controller.js";

@Module({})
export class AppModule {
  static register(environment: Environment = readEnvironment()): DynamicModule {
    return {
      module: AppModule,
      imports: [ScheduleModule.forRoot()],
      controllers: [HealthController, PlansController, StandController],
      providers: [
        { provide: ENVIRONMENT, useValue: environment },
        {
          provide: PlansService,
          useFactory: () => createPlans(environment),
        },
        PlansJob,
      ],
    };
  }
}

function createPlans(environment: Environment): Promise<PlansService> {
  return connectDatabase(environment).then((dataSource) =>
    PlansService.postgres(environment, dataSource),
  );
}
