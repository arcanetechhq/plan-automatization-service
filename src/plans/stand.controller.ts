import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
} from "@nestjs/common";
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { FaucetDto, HealthDto } from "./http.dto.js";
import { PlansService } from "./plans.service.js";

@ApiTags("Stand")
@Controller("plans")
export class StandController {
  constructor(private readonly plans: PlansService) {}

  @Post("reset")
  @ApiOperation({ summary: "Wipe stored plans and rotate the note salt" })
  @ApiOkResponse({ type: HealthDto })
  async reset(): Promise<HealthDto> {
    await this.plans.reset();
    return { ok: true };
  }

  @Post("faucet")
  @ApiOperation({ summary: "Fund a testnet account through Friendbot" })
  @ApiBody({ type: FaucetDto })
  @ApiOkResponse({ type: HealthDto })
  async faucet(@Body() body: FaucetDto): Promise<HealthDto> {
    const address = body.address?.trim() ?? "";
    if (!/^G[A-Z2-7]{55}$/.test(address)) {
      throw new BadRequestException("A Stellar address is required");
    }
    const funded = await fetch(
      `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`,
    );
    if (!funded.ok && funded.status !== 400) {
      throw new BadRequestException(
        `Friendbot failed: HTTP ${String(funded.status)}`,
      );
    }
    return { ok: true };
  }

  @Get(":id/presence")
  @ApiOperation({
    summary: "Report which pinned notes are present in the pool",
  })
  @ApiParam({
    name: "id",
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  @ApiOkResponse({ description: "Pinned-note presence report." })
  presence(@Param("id") id: string) {
    return this.plans.presence(id);
  }
}
