---
name: generate-e2e-test
description: 'Generate Playwright E2E tests from user stories or manual workflows; explore flow interactively before writing code.'
argument-hint: Write/paste your workflow description here along with hints about where to write the code.
allowed-tools: mcp__Playwright_browser_click, mcp__Playwright_browser_console_messages, mcp__Playwright_browser_drag, mcp__Playwright_browser_evaluate, mcp__Playwright_browser_file_upload, mcp__Playwright_browser_fill_form, mcp__Playwright_browser_handle_dialog, mcp__Playwright_browser_hover, mcp__Playwright_browser_navigate, mcp__Playwright_browser_navigate_back, mcp__Playwright_browser_network_requests, mcp__Playwright_browser_press_key, mcp__Playwright_browser_resize, mcp__Playwright_browser_select_option, mcp__Playwright_browser_snapshot, mcp__Playwright_browser_take_screenshot, mcp__Playwright_browser_type, mcp__Playwright_browser_wait_for, mcp__Playwright_browser_mouse_click_xy, mcp__Playwright_browser_mouse_drag_xy, mcp__Playwright_browser_mouse_move_xy, mcp__Playwright_browser_verify_element_visible, mcp__Playwright_browser_verify_text_visible, mcp__Playwright_browser_verify_value, Read, Write, Edit, Grep, Glob, Bash, TodoWrite
---

# Generate E2E test

Turn the requested workflow into a passing Playwright test grounded in an actual browser session.

$ARGUMENTS

Use the project's test environment, fixtures, and existing authentication helpers. Ask the user to authenticate or prepare test data when needed. Run the requested flow against an authorized environment and use disposable data for state-changing steps.

Use an available browser tool or a Playwright script suited to the flow. Capture the page state where it informs actions, selectors, expected results, or diagnosis. Browser session element references are useful for exploration. In the test, use stable role/name, label, or test ID locators scoped to the right container. A locator that matches more than one element fails in strict mode, and an unscoped text match can land on a toast, so confirm each locator resolves to a single element. An action missing from the page may sit behind a "More actions" menu. Assert user-visible results and rely on Playwright's auto-waiting and retrying assertions or the project's own readiness helpers.

Place the test alongside comparable specs and reuse project fixtures and cleanup conventions. Use [Playwright examples](references/playwright-examples.md) if the project has no nearby example of the interaction.

Run the new spec with the project's command. Use the failure output, trace, DOM, network, or console evidence to investigate. If the environment blocks reproduction or validation, report the exact blocker and what you verified.
