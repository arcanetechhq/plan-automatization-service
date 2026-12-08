import type { Plan } from "@arcanetech/privacy-sdk-automatization-plan";

export type ProofCommand =
  | {
      readonly kind: "initial";
      readonly plan: Plan;
      readonly depositor: string;
    }
  | {
      readonly kind: "deposit";
      readonly planId: string;
      readonly depositor: string;
    }
  | {
      readonly kind: "confirm";
      readonly plan: Plan;
      readonly authorization: string;
      readonly depositor: string;
    }
  | {
      readonly kind: "authorize";
      readonly planId: string;
      readonly authorization: string;
      readonly depositor: string;
    }
  | { readonly kind: "submit-next"; readonly planId: string }
  | { readonly kind: "run-due" }
  | { readonly kind: "reset" };

export interface ProofEnvelope {
  readonly id: string;
  readonly command: ProofCommand;
}

export interface ProofReply {
  readonly id: string;
  readonly ok: boolean;
  readonly result?: unknown;
  readonly reason?: string;
}
