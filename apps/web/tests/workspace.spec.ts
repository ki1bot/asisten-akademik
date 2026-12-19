import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.describe("Keamanan formulir autentikasi", () => {
  test.use({
    javaScriptEnabled: false,
  });

  test("formulir login tidak dapat dikirim sebelum React siap", async ({
    page,
  }) => {
    test.setTimeout(90000);

    const apiURL = process.env.E2E_API_URL;
    const webURL = process.env.E2E_WEB_URL;

    if (!apiURL || !webURL || process.env.E2E_CONFIRM_TEST_ENV !== "true") {
      test.skip(true, "Gunakan environment dan database pengujian terpisah");

      return;
    }

    const webBase = webURL.replace(/\/$/, "");

    await page.goto(`${webBase}/login`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    const form = page.getByTestId("login-form");

    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute("method", "post");
    await expect(form).toHaveAttribute("data-ready", "false");

    await expect(page.locator("#login-email")).toBeDisabled();
    await expect(page.locator("#login-password")).toBeDisabled();

    await expect(
      page.getByRole("button", {
        name: "Masuk",
        exact: true,
      }),
    ).toBeDisabled();

    await expect(page).toHaveURL(`${webBase}/login`);
  });
});

test("pengguna dapat mengelola workspace akademik", async ({
  page,
  request,
}) => {
  test.setTimeout(180000);

  const apiURL = process.env.E2E_API_URL;
  const webURL = process.env.E2E_WEB_URL;

  if (!apiURL || !webURL || process.env.E2E_CONFIRM_TEST_ENV !== "true") {
    test.skip(true, "Gunakan environment dan database pengujian terpisah");

    return;
  }

  const apiBase = apiURL.replace(/\/$/, "");
  const webBase = webURL.replace(/\/$/, "");

  const expectReady = expect.configure({
    timeout: 45000,
  });

  await expect
    .poll(
      async () => {
        try {
          const response = await request.get(`${apiBase}/health`, {
            timeout: 5000,
          });

          return response.status();
        } catch {
          return 0;
        }
      },
      {
        timeout: 60000,
        intervals: [500, 1000, 2000],
        message: "Menunggu backend E2E siap",
      },
    )
    .toBe(200);

  await expect
    .poll(
      async () => {
        try {
          const response = await request.get(`${webBase}/login`, {
            timeout: 15000,
          });

          return response.status();
        } catch {
          return 0;
        }
      },
      {
        timeout: 60000,
        intervals: [500, 1000, 2000],
        message: "Menunggu website E2E siap",
      },
    )
    .toBe(200);

  const email = `${randomUUID()}@example.test`;
  const password = `WorkspaceTest${randomUUID().replace(/-/g, "")}1`;

  const registration = await request.post(`${apiBase}/auth/register`, {
    data: {
      name: "Workspace E2E",
      email,
      password,
      deviceName: "Playwright Test",
    },
  });

  expect(registration.status()).toBe(201);

  await page.goto(`${webBase}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });

  await expectReady(
    page.getByRole("heading", {
      name: "Masuk ke KampusHub",
      exact: true,
    }),
  ).toBeVisible();

  const loginForm = page.getByTestId("login-form");

  await expectReady(loginForm).toHaveAttribute("method", "post");
  await expectReady(loginForm).toHaveAttribute("data-ready", "true");

  const emailInput = page.locator("#login-email");
  const passwordInput = page.locator("#login-password");

  const loginButton = page.getByRole("button", {
    name: "Masuk",
    exact: true,
  });

  await expectReady(emailInput).toBeEnabled();
  await expectReady(passwordInput).toBeEnabled();
  await expectReady(loginButton).toBeEnabled();

  await emailInput.fill(email);
  await passwordInput.fill(password);

  const [loginResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === `${apiBase}/auth/login` &&
        response.request().method() === "POST",
      {
        timeout: 45000,
      },
    ),
    loginButton.click(),
  ]);

  expect(loginResponse.status()).toBe(200);

  await expectReady(page).toHaveURL(`${webBase}/dashboard`);

  const workspaceLink = page.getByRole("link", {
    name: "Workspace dan Pengaturan",
    exact: true,
  });

  await expectReady(workspaceLink).toBeVisible();

  await workspaceLink.click();

  await expectReady(page).toHaveURL(`${webBase}/workspace`);

  await expectReady(
    page.getByRole("heading", {
      name: "Workspace",
      exact: true,
    }),
  ).toBeVisible();

  await expectReady(
    page.getByRole("heading", {
      name: "Folder dan materi",
      exact: true,
    }),
  ).toBeVisible();

  const folderName = `Folder E2E ${randomUUID().slice(0, 8)}`;

  await page
    .getByLabel("Nama folder", {
      exact: true,
    })
    .fill(folderName);

  await page
    .getByRole("button", {
      name: "Tambah folder",
      exact: true,
    })
    .click();

  await expectReady(
    page.getByRole("button", {
      name: folderName,
      exact: true,
    }),
  ).toBeVisible();

  await page.reload({
    waitUntil: "domcontentloaded",
  });

  await expectReady(
    page.getByRole("heading", {
      name: "Workspace",
      exact: true,
    }),
  ).toBeVisible();

  await expectReady(
    page.getByRole("button", {
      name: folderName,
      exact: true,
    }),
  ).toBeVisible();

  const groupName = `Kelompok E2E ${randomUUID().slice(0, 8)}`;

  await page
    .getByLabel("Nama kelompok", {
      exact: true,
    })
    .fill(groupName);

  await page
    .getByRole("button", {
      name: "Buat kelompok",
      exact: true,
    })
    .click();

  await expectReady(
    page.getByRole("heading", {
      name: groupName,
      exact: true,
    }),
  ).toBeVisible();

  await expectReady(
    page.getByText("Kode undangan:", {
      exact: false,
    }),
  ).toBeVisible();

  const backupButton = page.getByRole("button", {
    name: "Buat backup",
    exact: true,
  });

  await expectReady(backupButton).toBeVisible();
  await expectReady(backupButton).toBeEnabled();

  const [backupResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === `${apiBase}/workspace/backups` &&
        response.request().method() === "POST",
      {
        timeout: 65000,
      },
    ),
    backupButton.click(),
  ]);

  expect(backupResponse.ok()).toBe(true);

  await expectReady(
    page
      .getByRole("button", {
        name: "Restore",
        exact: true,
      })
      .first(),
  ).toBeVisible();
});
