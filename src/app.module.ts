import { Module, type DynamicModule } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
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

async function createPlans(environment: Environment): Promise<PlansService> {
  const cert = environment.DATABASE_CERT;
  const dataSource = new DataSource({
    type: "postgres",
    url:
      cert.length === 0
        ? environment.DATABASE_URL
        : withoutSslQuery(environment.DATABASE_URL),
    ...(cert.length === 0 ? {} : { ssl: { ca: cert } }),
    migrations: [Plans1730000000000, ServiceSettings1730000000001],
  });
  await dataSource.initialize();
  await dataSource.runMigrations();
  return PlansService.postgres(environment, dataSource);
}

function withoutSslQuery(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete("sslmode");
  parsed.searchParams.delete("ssl");
  parsed.searchParams.delete("sslrootcert");
  return parsed.toString();
}
