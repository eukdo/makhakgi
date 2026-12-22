import { campusMenu } from "@/server/campus-menu";

export async function GET() {
  try {
    return Response.json(await campusMenu(), {
      headers: { "Cache-Control": "public, s-maxage=1800" },
    });
  } catch {
    return Response.json(
      { error: "교내 식당 메뉴를 불러오지 못했어요." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
