import * as z from "zod/mini";

// zod/mini: same validation, a fraction of the size in the browser bundle.
export const contactSchema = z.object({
  name: z
    .string("Please tell me your name.")
    .check(z.minLength(2, "Please tell me your name."), z.maxLength(100, "Please keep the name under 100 characters.")),
  email: z.email("Please enter a valid email address."),
  message: z
    .string("A few more details would help — at least 10 characters.")
    .check(
      z.minLength(10, "A few more details would help — at least 10 characters."),
      z.maxLength(5000, "Please keep the message under 5000 characters."),
    ),
  // Honeypot — real users never see it; a filled value is handled in
  // sendContact() (fake success), not rejected here, so bots learn nothing.
  company: z.optional(z.string()),
  // Cloudflare Turnstile token (the widget writes this field into the form).
  "cf-turnstile-response": z.optional(z.string()),
  // Milliseconds between the form appearing and the submit (set by the client
  // script; absent without JS). Instant submits are treated like the honeypot.
  elapsed: z.optional(z.coerce.number()),
});

export type ContactInput = z.infer<typeof contactSchema>;
