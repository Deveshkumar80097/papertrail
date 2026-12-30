import type { Metadata } from "next";
import { CustomerTracker } from "@/components/CustomerTracker";

export const metadata: Metadata = {
  title: "Track Your Order — PaperTrail",
  description: "Check the live status of your document service order.",
};

export default function TrackPage() {
  return <CustomerTracker />;
}
