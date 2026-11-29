"use client";

import { useActionState } from "react";
import { createPromotion, type FormState } from "./actions";

const initialState: FormState = { error: null };

export function PromotionForm() {
  const [state, formAction, pending] = useActionState(
    createPromotion,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3 promotion-form">
      <h2 className="font-medium">New promotion</h2>
      <label className="flex flex-col gap-1 text-sm">
        Title
        <input
          name="title"
          type="text"
          required
          className="rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Body
        <textarea
          name="body"
          required
          rows={2}
          className="rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Link URL (optional)
        <input
          name="linkUrl"
          type="url"
          placeholder="https://…"
          className="rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Image URL (optional)
        <input
          name="imageUrl"
          type="url"
          placeholder="https://…"
          className="rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Starts (optional)
          <input
            name="startsAt"
            type="datetime-local"
            className="rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Ends (optional)
          <input
            name="endsAt"
            type="datetime-local"
            className="rounded border border-zinc-300 px-2 py-1"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Sort order (lower shows first)
        <input
          name="sortOrder"
          type="number"
          defaultValue={0}
          className="w-24 rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white"
      >
        {pending ? "Saving…" : "Add promotion"}
      </button>
      {state.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
