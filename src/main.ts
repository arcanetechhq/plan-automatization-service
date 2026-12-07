import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { readEnvironment } from "./config/environment.js";
import { PlanExceptionFilter } from "./plans/plan-exception.filter.js";

const environment = readEnvironment();

const app = await NestFactory.create(AppModule.register(environment));
app.enableCors();
app.useGlobalFilters(new PlanExceptionFilter(environment.SERVICE_SCALAR));

const openApi = new DocumentBuilder()
  .setTitle("Plan automation service")
  .setDescription(
    "Compose, confirm, and execute confidential transfer plans against one Stellar privacy pool.",
  )
  .setVersion("0.1.0")
  .build();
SwaggerModule.setup("swagger", app, SwaggerModule.createDocument(app, openApi));

await app.listen(environment.PORT, "0.0.0.0");
