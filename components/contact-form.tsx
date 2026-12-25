"use client";

import { useState } from "react";
import { EMAIL } from "@/lib/content";

/** There is no mail server behind this site, so the form hands off to the visitor's mail app. */
export default function ContactForm() {
  const [opened, setOpened] = useState(false);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const body = `${String(data.get("message")).trim()}\n\n${name}`;
    location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(`Portfolio message from ${name}`)}&body=${encodeURIComponent(body)}`;
    setOpened(true);
  };

  return (
    <form className="contact-form" onSubmit={submit}>
      <label>
        Your name
        <input name="name" autoComplete="name" required maxLength={80} />
      </label>
      <label>
        Message
        <textarea name="message" rows={4} required maxLength={1500} placeholder="The role, project or idea you have in mind" />
      </label>
      <button className="button" type="submit">Write the email</button>
      <p role="status" className="form-note">
        {opened ? <>Your mail app should be open with the message filled in. If nothing happened, write to {EMAIL}.</> : "Opens your mail app with the message filled in."}
      </p>
    </form>
  );
}
