// Next.js reads these when it builds, so set SITEGORE_PUBLIC_URL for `next build` too.
import { previewHeaders } from "@sitegore/kit";

const publicUrl = process.env.SITEGORE_PUBLIC_URL || process.env.SITEGORE_URL;

export default {
  async headers() {
    const headers = Object.entries(previewHeaders(publicUrl)).map(([key, value]) => ({ key, value }));
    return [{ source: "/preview", headers }];
  },
};
