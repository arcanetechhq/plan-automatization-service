import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import {
  ApiBody,
  ApiAcceptedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import {
  ConfirmPlanDto,
  DepositAuthorizationDto,
  DepositorDto,
  DraftRecipientsDto,
  InitialSigningDto,
  InsertDepositDto,
  MoveDepositDto,
  PlaceBodyDto,
  PlanBodyDto,
  PlanIdDto,
} from "./http.dto.js";
import { jsonReady, planFromBody } from "./json-plan.js";
import { PlansService } from "./plans.service.js";

@ApiTags("Plans")
@Controller("plans")
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Post("drafts")
  @ApiOperation({ summary: "Compose a draft plan from payout recipients" })
  @ApiBody({ type: DraftRecipientsDto })
  @ApiOkResponse({ description: "Draft plan document." })
  async drafts(@Body() body: DraftRecipientsDto) {
    return jsonReady(
      await this.plans.compose(
        body.recipients.map((recipient) => ({
          account: recipient.account,
          amount: BigInt(recipient.amount),
          ...(recipient.delivery === undefined
            ? {}
            : { delivery: recipient.delivery }),
        })),
      ),
    );
  }

  @Post("drafts/free-tokens")
  @ApiOperation({ summary: "Revise free tokens on one step of a draft" })
  @ApiBody({ type: PlaceBodyDto })
  @ApiOkResponse({ description: "Revised draft plan document." })
  async freeTokens(@Body() body: PlaceBodyDto) {
    return jsonReady(
      await this.plans.reviseFreeTokens(
        planFromBody(body.plan),
        body.place,
        BigInt(body.freeTokens ?? "0"),
      ),
    );
  }

  @Post("drafts/deposits")
  @ApiOperation({ summary: "Insert a deposit row into a draft" })
  @ApiBody({ type: InsertDepositDto })
  @ApiOkResponse({ description: "Revised draft plan document." })
  async deposits(@Body() body: InsertDepositDto) {
    return jsonReady(
      await this.plans.insertDeposit(planFromBody(body.plan), body.rowIndex),
    );
  }

  @Post("drafts/deposit-moves")
  @ApiOperation({ summary: "Move amount between deposit rows of a draft" })
  @ApiBody({ type: MoveDepositDto })
  @ApiOkResponse({ description: "Revised draft plan document." })
  async moves(@Body() body: MoveDepositDto) {
    return jsonReady(
      await this.plans.moveDepositAmount(planFromBody(body.plan), {
        fromRowIndex: body.fromRowIndex,
        toRowIndex: body.toRowIndex,
        amount: BigInt(body.amount),
      }),
    );
  }

  @Post("drafts/fee-coverage")
  @ApiOperation({ summary: "Raise free tokens so quoted fees fit" })
  @ApiBody({ type: PlanBodyDto })
  @ApiOkResponse({ description: "Revised draft plan document." })
  async feeCoverage(@Body() body: PlanBodyDto) {
    return jsonReady(await this.plans.coverQuotedFees(planFromBody(body.plan)));
  }

  @Post("drafts/intervals")
  @ApiOperation({ summary: "Replace one step interval on a draft" })
  @ApiBody({ type: PlaceBodyDto })
  @ApiOkResponse({ description: "Revised draft plan document." })
  intervals(@Body() body: PlaceBodyDto) {
    return jsonReady(
      this.plans.replaceStepInterval(
        planFromBody(body.plan),
        body.place,
        BigInt(body.interval ?? "0"),
      ),
    );
  }

  @Post("drafts/initial-signing")
  @HttpCode(202)
  @ApiOperation({ summary: "Start the initial deposit proof" })
  @ApiBody({ type: InitialSigningDto })
  @ApiAcceptedResponse({ description: "Signing job id. Poll signing-jobs." })
  initialSigning(@Body() body: InitialSigningDto) {
    return {
      id: this.plans.beginInitialSigning(
        planFromBody(body.plan),
        body.depositor ?? "",
      ),
      status: "pending" as const,
    };
  }

  @Get("signing-jobs/:jobId")
  @ApiOperation({ summary: "Read a deposit proof job" })
  @ApiParam({ name: "jobId" })
  @ApiOkResponse({
    description: "pending, empty, failed, or the invocation when ready.",
  })
  signingJob(@Param("jobId") jobId: string) {
    const job = this.plans.signingJob(jobId);
    if (job === undefined) {
      throw new NotFoundException("Signing job not found");
    }
    if (job.status !== "ready") {
      return { id: jobId, ...job };
    }
    return { id: jobId, status: "ready" as const, ...job.invocation };
  }

  @Post()
  @ApiOperation({ summary: "Confirm a plan with the signed initial deposit" })
  @ApiBody({ type: ConfirmPlanDto })
  @ApiOkResponse({ type: PlanIdDto })
  confirm(@Body() body: ConfirmPlanDto) {
    return this.plans.confirmPlan(
      planFromBody(body.plan),
      body.sorobanAuthorization,
      body.depositor ?? "",
    );
  }

  @Get(":id")
  @ApiOperation({ summary: "Read a confirmed plan" })
  @ApiParam({
    name: "id",
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  @ApiOkResponse({ description: "Plan document." })
  async read(@Param("id") id: string) {
    return jsonReady(await this.plans.readPlan(id));
  }

  @Post(":id/deposit-signing")
  @HttpCode(202)
  @ApiOperation({ summary: "Start the next due deposit proof" })
  @ApiParam({
    name: "id",
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  @ApiBody({ type: DepositorDto })
  @ApiAcceptedResponse({ description: "Signing job id. Poll signing-jobs." })
  depositSigning(@Param("id") id: string, @Body() body: DepositorDto) {
    return {
      id: this.plans.beginDepositSigning(id, body?.depositor ?? ""),
      status: "pending" as const,
    };
  }

  @Post(":id/deposit-authorizations")
  @HttpCode(204)
  @ApiOperation({ summary: "Store a signed authorization for a due deposit" })
  @ApiParam({
    name: "id",
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  @ApiBody({ type: DepositAuthorizationDto })
  @ApiNoContentResponse()
  authorize(@Param("id") id: string, @Body() body: DepositAuthorizationDto) {
    return this.plans.authorize(
      id,
      body.sorobanAuthorization,
      body.depositor ?? "",
    );
  }

  @Post(":id/next-step")
  @HttpCode(204)
  @ApiOperation({ summary: "Submit the next due step" })
  @ApiParam({
    name: "id",
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  @ApiNoContentResponse()
  nextStep(@Param("id") id: string) {
    return this.plans.submitNext(id);
  }
}
