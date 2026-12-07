import { Module, type DynamicModule } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
  ENVIRONMENT,
  readEnvironment,
  type Environment,
} from "./config/environment.js";
import { HealthController } from "./health.controller.js";
import { Plans1730000000000 } from "./migrations/1730000000000-plans.js";
import { ServiceSettings1730000000001 } from "./migrations/1730000000001-service-settings.js";
import { PlansJob } from "./plans/plans.job.js";
import { PlansController } from "./plans/plans.controller.js";
import { PlansService } from "./plans/plans.service.js";
import { StandController } from "./plans/stand.controller.js";

@Module({})
export class AppModule {
  static register(environment: Environment = readEnvironment()): DynamicModule {
    return {
      module: AppModule,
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

async function createPlans(environment: Environment): Promise<PlansService> {
  const dataSource = new DataSource({
    type: "postgres",
    url: environment.DATABASE_URL,
    migrations: [Plans1730000000000, ServiceSettings1730000000001],
  });
  await dataSource.initialize();
  await dataSource.runMigrations();
  return PlansService.postgres(environment, dataSource);
}
