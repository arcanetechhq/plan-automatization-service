import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class HealthDto {
  @ApiProperty({ example: true })
  ok!: boolean;
}

export class RecipientDto {
  @ApiProperty({
    example: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  })
  account!: string;

  @ApiProperty({
    example: "10000000",
    description: "Amount in the service asset's minor units.",
  })
  amount!: string;

  @ApiPropertyOptional({ enum: ["public", "private"] })
  delivery?: "public" | "private";
}

export class DraftRecipientsDto {
  @ApiProperty({ type: [RecipientDto] })
  recipients!: RecipientDto[];
}

export class StepPlaceDto {
  @ApiProperty({ example: 0 })
  rowIndex!: number;

  @ApiProperty({ enum: ["deposit", "transfer", "withdrawal"] })
  role!: "deposit" | "transfer" | "withdrawal";
}

export class PlanBodyDto {
  @ApiProperty({
    type: "object",
    additionalProperties: true,
    description: "Plan document. Amounts are decimal strings.",
  })
  plan!: Record<string, unknown>;
}

export class PlaceBodyDto extends PlanBodyDto {
  @ApiProperty({ type: StepPlaceDto })
  place!: StepPlaceDto;

  @ApiPropertyOptional({ example: "1" })
  freeTokens?: string;

  @ApiPropertyOptional({ example: "0" })
  interval?: string;
}

export class InsertDepositDto extends PlanBodyDto {
  @ApiProperty({ example: 1 })
  rowIndex!: number;
}

export class MoveDepositDto extends PlanBodyDto {
  @ApiProperty({ example: 0 })
  fromRowIndex!: number;

  @ApiProperty({ example: 1 })
  toRowIndex!: number;

  @ApiProperty({ example: "1000000" })
  amount!: string;
}

export class InitialSigningDto extends PlanBodyDto {
  @ApiPropertyOptional({
    description: "Stellar account that will sign the initial deposit.",
  })
  depositor?: string;
}

export class ConfirmPlanDto extends PlanBodyDto {
  @ApiProperty({ description: "Signed Soroban authorization entry, XDR." })
  sorobanAuthorization!: string;

  @ApiPropertyOptional()
  depositor?: string;
}

export class DepositorDto {
  @ApiPropertyOptional()
  depositor?: string;
}

export class DepositAuthorizationDto {
  @ApiProperty({ description: "Signed Soroban authorization entry, XDR." })
  sorobanAuthorization!: string;

  @ApiPropertyOptional()
  depositor?: string;
}

export class PlanIdDto {
  @ApiProperty({
    example:
      "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4",
  })
  id!: string;
}

export class FaucetDto {
  @ApiProperty({
    description: "Stellar account to fund through Friendbot.",
    example: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  })
  address?: string;
}
