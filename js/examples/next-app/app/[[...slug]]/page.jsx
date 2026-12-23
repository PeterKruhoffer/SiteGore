// Every published page. Nothing is cached, so a publish shows at once.
import { notFound, permanentRedirect } from "next/navigation";
import { CmsError, view } from "@sitegore/kit";
import { Page } from "../../components/Blocks";
import { cms, publicUrl } from "../../cms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const content = await load(params).catch(() => null);
  return content && { title: content.page.seo.title || content.page.title, description: content.page.seo.description };
}

async function load(params) {
  const { slug = [] } = await params;
  return cms.content("/" + slug.join("/"));
}

export default async function Live({ params }) {
  let content;
  try {
    content = await load(params);
  } catch (error) {
    if (!(error instanceof CmsError) || error.status === 0) return <p className="down">The CMS is not answering. Try again in a minute.</p>;
    if (error.redirect) permanentRedirect(error.redirect);
    notFound();
  }
  return <Page view={view(content, { publicUrl })} />;
}
