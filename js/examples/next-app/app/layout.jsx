import "./site.css";

// A site with several languages sets `lang` per page, from the content's `language`.
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
