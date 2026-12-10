import { afterEach, expect, test } from "bun:test";
import { Badge } from "@howardism/ui/components/badge";
import { Button } from "@howardism/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@howardism/ui/components/field";
import { Input } from "@howardism/ui/components/input";
import { Textarea } from "@howardism/ui/components/textarea";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

afterEach(cleanup);

test("the styled button submits only when given the submit type", () => {
  render(
    <form>
      <Button>Preview</Button>
      <Button type="submit">Save</Button>
    </form>
  );
  const button = screen.getByRole("button", { name: "Save" });
  expect(button.getAttribute("type")).toBe("submit");
  expect(
    screen.getByRole("button", { name: "Preview" }).getAttribute("type")
  ).toBe("button");
});

test("styled links keep their destination and contents through composition", () => {
  render(
    <>
      <Button render={<a href="/articles" />}>Articles</Button>
      <Badge render={<a href="/shelf" />} variant="chip">
        Shelf
      </Badge>
    </>
  );
  expect(
    screen.getByRole("link", { name: "Articles" }).getAttribute("href")
  ).toBe("/articles");
  const badge = screen.getByRole("link", { name: "Shelf" });
  expect(badge.getAttribute("href")).toBe("/shelf");
  expect(badge.dataset.variant).toBe("chip");
});

test("form controls keep their labels, descriptions, and native editing", () => {
  render(
    <form>
      <Field name="title">
        <FieldLabel>Title</FieldLabel>
        <Input />
        <FieldDescription>This appears on your shelf.</FieldDescription>
      </Field>
      <Textarea aria-label="Notes" defaultValue="Read later" />
    </form>
  );
  const title = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Title",
  });
  const description = screen.getByText("This appears on your shelf.");
  expect(title.getAttribute("aria-describedby")).toBe(description.id);
  fireEvent.input(title, { target: { value: "New title" } });
  expect(title.value).toBe("New title");
  const notes = screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "Notes",
  });
  expect(notes.value).toBe("Read later");
});
