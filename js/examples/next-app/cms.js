// SITEGORE_URL is where this server reaches the CMS; SITEGORE_PUBLIC_URL where browsers do.
import { createClient } from "@sitegore/kit";

export const cms = createClient({ url: process.env.SITEGORE_URL, key: process.env.SITEGORE_API_KEY });
export const publicUrl = process.env.SITEGORE_PUBLIC_URL || process.env.SITEGORE_URL;
