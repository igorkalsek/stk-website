import type { APIRoute } from 'astro';
import { getRaceSocialPreviews } from '../../../race-social-previews';

export const prerender = true;

export async function getStaticPaths() {
  const previews = await getRaceSocialPreviews();
  // Identical JPEGs can share the content-addressed URL.
  const files = new Map([...previews.values()].map(({ file, jpeg }) => [file, jpeg]));
  return [...files].map(([file, jpeg]) => ({ params: { file }, props: { jpeg } }));
}

export const GET: APIRoute = ({ props }) => new Response(new Uint8Array(props.jpeg), {
  headers: { 'Content-Type': 'image/jpeg' }
});
