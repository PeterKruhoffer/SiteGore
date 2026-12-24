// Map each component type to your own markup. The kit's components show a field and, in a
// preview, let editors change it on the page; everything else is ordinary React. `sizes` on a picture lets
// browsers load a small file where a small one will do.
import { Component, Image, Item, Region, RichText, Text } from "@sitegore/kit/react";

const renderers = {
  hero: ({ view, c }) => (
    <header className="hero">
      <div>
        <Text view={view} source={c} field="eyebrow" as="p" className="eyebrow" />
        <Text view={view} source={c} field="title" as="h1" />
        <RichText view={view} source={c} field="body" />
      </div>
      <Image view={view} source={c} field="image" sizes="(min-width: 640px) 432px, 90vw" />
    </header>
  ),
  text: ({ view, c }) => (
    <section className="text">
      <Text view={view} source={c} field="title" as="h2" />
      <RichText view={view} source={c} field="body" />
    </section>
  ),
  callout: ({ view, c }) => (
    <aside className="callout">
      <Text view={view} source={c} field="title" as="h2" />
      <RichText view={view} source={c} field="body" />
    </aside>
  ),
  quote: ({ view, c }) => (
    <figure className="quote">
      <Text view={view} source={c} field="quote" as="blockquote" />
      <Text view={view} source={c} field="name" as="figcaption" />
    </figure>
  ),
  figure: ({ view, c }) => (
    <figure className="figure">
      <Image view={view} source={c} field="image" sizes="(min-width: 960px) 864px, 90vw" />
      <Text view={view} source={c} field="caption" as="figcaption" />
    </figure>
  ),
  // A group field: each entry is read like a component.
  stats: ({ view, c }) => (
    <section className="stats">
      <Text view={view} source={c} field="title" as="h2" />
      <dl>
        {view.entries(c, "entries").map((entry) => (
          <div key={entry.path}>
            <Text view={view} source={entry} field="value" as="dt" />
            <Text view={view} source={entry} field="label" as="dd" />
          </div>
        ))}
      </dl>
    </section>
  ),
  // Shared items: editors learn that a change to one shows on every page that uses it.
  people: ({ view, c }) => (
    <section className="people">
      <Text view={view} source={c} field="title" as="h2" />
      <ul>
        {view.items(c, "people").map((person) => (
          <Item key={person.id} item={person} as="li">
            <Image view={view} source={person} field="portrait" sizes="96px" width={96} height={96} />
            <h3>{person.name}</h3>
            <Text view={view} source={person} field="role" as="p" />
          </Item>
        ))}
      </ul>
    </section>
  ),
  // Components inside components: the accordion's panels, and what each panel shows.
  accordion: ({ view, c }) => (
    <section className="accordion">
      <Text view={view} source={c} field="title" as="h2" />
      <Blocks view={view} region="sections" parent={c} />
    </section>
  ),
  accordion_section: ({ view, c }) => (
    <details>
      <summary>
        <Text view={view} source={c} field="title" />
      </summary>
      <Blocks view={view} region="content" parent={c} />
    </details>
  ),
};

/** The components in one region of the page, or of `parent`. */
function Blocks({ view, region, parent }) {
  return (
    <Region view={view} name={region} parent={parent} className="region">
      {(c) => {
        const Renderer = renderers[c.type_id];
        return (
          <Component view={view} component={c} className="block">
            {Renderer ? <Renderer view={view} c={c} /> : <p className="unknown">No renderer for {c.type_id}</p>}
          </Component>
        );
      }}
    </Region>
  );
}

/** A whole page, region by region; the same for live pages and previews. */
export function Page({ view }) {
  return (
    <>
      <nav className="top">
        <a href="/">Claret &amp; Co.</a> <span>Next.js example</span>
      </nav>
      <main>
        {view.content.template.regions.map(({ name }) => (
          <Blocks key={name} view={view} region={name} />
        ))}
      </main>
    </>
  );
}
