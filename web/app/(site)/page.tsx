import type { Metadata } from "next";
import { Charge } from "../_landing/Charge";
import { Hero } from "../_landing/Hero";
import { Questions } from "../_landing/Questions";
import { Ways } from "../_landing/Ways";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      <Charge />
      <Hero />
      <Ways />
      <Questions ia={Boolean(process.env.GEMINI_API_KEY)} />
    </>
  );
}
