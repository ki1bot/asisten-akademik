import { ImageResponse } from "next/og";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ size: string }>;
  },
) {
  const { size } = await context.params;

  if (size !== "192" && size !== "512") {
    return new Response("Not Found", {
      status: 404,
    });
  }

  const dimension = Number(size);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#173c34",
        color: "#ffffff",
        fontSize: dimension * 0.52,
        fontWeight: 800,
      }}
    >
      K
    </div>,
    {
      width: dimension,
      height: dimension,
    },
  );
}
