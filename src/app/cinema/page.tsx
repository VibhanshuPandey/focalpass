import type { Metadata } from "next";
import { CinemaView } from "./CinemaView";

export const metadata: Metadata = { title: "Grand Cinema · FocalPass" };

export default function CinemaPage() {
  return <CinemaView homeHref="/" />;
}
