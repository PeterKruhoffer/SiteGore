// Every published page. Nothing is cached, so a publish shows at once.
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { CmsError, view } from "@sitegore/kit";
import { Page } from "../../components/Blocks";
import { cms, publicUrl } from "../../cms";

export const dynamic = "force-dynamic";

const load = cache(async (path) => {
  try {
    return await cms.content(path);
  } catch (error) {
    // Only 404 means that nothing is live here. Next.js logs any other error, such as a wrong API key,
    // answers 500 and shows app/error.jsx, so that nobody keeps the error as the page.
    if (!(error instanceof CmsError) || error.status !== 404) throw error;
    if (error.redirect) permanentRedirect(error.redirect);
    notFound();
  }
});

const pathOf = async (params) => "/" + ((await params).slug ?? []).join("/");

export async function generateMetadata({ params }) {
  const { page } = await load(await pathOf(params));
  return { title: page.seo.title || page.title, description: page.seo.description };
}

export default async function Live({ params }) {
  return <Page view={view(await load(await pathOf(params)), { publicUrl })} />;
}
