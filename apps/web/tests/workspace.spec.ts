import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("pengguna dapat mengelola workspace akademik", async ({
  page,
  request,
}) => {
  const apiURL = process.env.E2E_API_URL;
  const webURL = process.env.E2E_WEB_URL;

  test.skip(
    !apiURL || !webURL || process.env.E2E_CONFIRM_TEST_ENV !== "true",
    "Gunakan environment dan database pengujian terpisah",
  );

  const response = await request.post(`${apiURL}/auth/register`, {
    data: {
      name: "Workspace E2E",
      email: `${randomUUID()}@example.test`,
      password: "WorkspaceTest123",
      deviceName: "Playwright Test",
    },
  });

  expect(response.status()).toBe(201);

  const session = await response.json();

  await page.addInitScript((value) => {
    localStorage.setItem(
      "kampushub-auth",
      JSON.stringify({
        state: {
          user: value.user,
          accessToken: value.accessToken,
          refreshToken: value.refreshToken,
        },
        version: 0,
      }),
    );
  }, session);

  await page.goto(`${webURL}/workspace`);

  await expect(
    page.getByRole("heading", {
      name: "Workspace",
      exact: true,
    }),
  ).toBeVisible();

  const folderName = `Folder E2E ${randomUUID().slice(0, 8)}`;

  await page.getByLabel("Nama folder").fill(folderName);

  await page
    .getByRole("button", {
      name: "Tambah folder",
      exact: true,
    })
    .click();

  await expect(
    page.getByRole("button", {
      name: folderName,
      exact: true,
    }),
  ).toBeVisible();

  await page.reload();

  await expect(
    page.getByRole("button", {
      name: folderName,
      exact: true,
    }),
  ).toBeVisible();

  await page.getByLabel("Nama kelompok").fill("Kelompok E2E");

  await page
    .getByRole("button", {
      name: "Buat kelompok",
      exact: true,
    })
    .click();

  await expect(
    page.getByText("Kode undangan:", {
      exact: false,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole("button", {
      name: "Buat backup",
      exact: true,
    }),
  ).toBeVisible();

  await page
    .getByRole("button", {
      name: "Buat backup",
      exact: true,
    })
    .click();

  await expect(
    page
      .getByRole("button", {
        name: "Restore",
        exact: true,
      })
      .first(),
  ).toBeVisible();
});
