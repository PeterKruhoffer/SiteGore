"use client";

// Shown when a page cannot be drawn, such as when the CMS does not answer. Visitors do not see the reason; the log has it.
export default function Failed() {
  return <p className="down">The site cannot reach its content. Try again in a minute.</p>;
}
