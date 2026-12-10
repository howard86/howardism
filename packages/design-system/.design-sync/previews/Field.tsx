import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
} from "@howardism/design-system";
import { useState } from "react";

const Subscribe = ({ invalid = false }: { invalid?: boolean }) => {
  const [showInvalidEmail, setShowInvalidEmail] = useState(invalid);

  return (
    <form
      className="grid w-80 gap-4"
      onSubmit={(event) => event.preventDefault()}
    >
      <Field invalid={showInvalidEmail || undefined} name="email">
        <FieldLabel>Weekly digest</FieldLabel>
        <Input
          autoComplete="email"
          defaultValue={invalid ? "not-an-email" : ""}
          onValueChange={() => setShowInvalidEmail(false)}
          placeholder="you@example.com"
          required
          type="email"
        />
        <FieldDescription>
          New and revised AI-research notes, once a week.
        </FieldDescription>
        <FieldError match="valueMissing">Enter your email address.</FieldError>
        <FieldError match={showInvalidEmail || "typeMismatch"}>
          Enter a valid email address.
        </FieldError>
      </Field>
      <Button type="submit">Subscribe</Button>
    </form>
  );
};

export const Default = () => <Subscribe />;
export const WithError = () => <Subscribe invalid />;
