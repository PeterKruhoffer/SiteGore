// The CMS's page editor frames this page: set SITEGORE_PREVIEW_URL on the CMS to
// https://<this site>/preview. next.config.mjs adds the headers that let it. Everything here stays
// a server component; the bridge is a plain script.
import { notFound } from "next/navigation";
import { view } from "@sitegore/kit";
import { Bridge } from "@sitegore/kit/react";
import { Page } from "../../components/Blocks";
import { cms, publicUrl } from "../../cms";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function Preview({ searchParams }) {
  const { token } = await searchParams;
  const content = await cms.preview(String(token ?? "")).catch(() => null);
  if (!content) notFound();
  const v = view(content, { publicUrl });
  return (
    <>
      <Page view={v} />
      <Bridge view={v} />
    </>
  );
}
