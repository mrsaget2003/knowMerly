import type { MetadataRoute } from "next";
import legal from "../data/legal/legal.json";
import { siteUrl } from "./site";

/** L'accueil et les pages de data/legal/legal.json : une page ajoutée là-bas arrive ici toute seule. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl }, ...Object.keys(legal).map((slug) => ({ url: `${siteUrl}/${slug}` }))];
}
