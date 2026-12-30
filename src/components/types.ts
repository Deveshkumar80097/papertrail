import type { OrderStage, RiskStatus, ServiceType } from "@/lib/dates";
import type { PriorityFactor } from "@/lib/priority";
import type { HistoryAction } from "@/lib/workflow";

export interface OpsOrder {
  reference: string;
  customerName: string;
  email: string;
  service: ServiceType;
  serviceLabel: string;
  receivedOn: string;
  stage: OrderStage;
  stageLabel: string;
  stageSince: string;
  neededBy: string | null;
  heldFrom: OrderStage | null;
  holdReason: string | null;
  dueDate: string;
  riskStatus: RiskStatus;
  daysInStage: number;
  neededByBeforeDue: boolean;
  isPossibleDuplicate: boolean;
  duplicateOf: string[];
  nextStage: OrderStage | null;
  rank?: number;
  score?: number;
  primaryReason?: string;
  factors?: PriorityFactor[];
}

export interface OrderHistoryItem {
  id: number;
  action: HistoryAction;
  fromStage: OrderStage;
  fromStageLabel: string;
  toStage: OrderStage;
  toStageLabel: string;
  reason: string | null;
  changedBy: string;
  changedAt: string;
}

export interface OrdersCounts {
  total: number;
  open: number;
  late: number;
  atRisk: number;
  onHold: number;
  duplicates: number;
}

export interface OrdersResponse {
  today: string;
  counts: OrdersCounts;
  orders: OpsOrder[];
}

export interface OrderDetailResponse {
  today: string;
  order: OpsOrder;
  history: OrderHistoryItem[];
}

export interface CustomerOrderView {
  reference: string;
  customerName: string;
  service: ServiceType;
  serviceLabel: string;
  receivedOn: string;
  stage: OrderStage;
  stageLabel: string;
  stageDescription: string;
  progressStage: Exclude<OrderStage, "ON_HOLD">;
  isOnHold: boolean;
  isDelivered: boolean;
  holdMessage: string | null;
  estimatedCompletionDate: string;
}
