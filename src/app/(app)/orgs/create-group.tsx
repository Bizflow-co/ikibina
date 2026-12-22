"use client";
// "Create a group" on /orgs. The person creating it becomes its Chairman.
import { useActionState, useState } from "react";
import { submitKeepingValues } from "@/components/form-utils";
import { GroupFields } from "@/components/GroupFields";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import ui from "@/components/ui.module.css";
import { en } from "@/messages/en";
import { createGroup, type GroupFormState } from "@/server/groups";

const t = en.groups;

export function CreateGroupButton() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={`${ui.button} ${ui.primary}`}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <PlusIcon />
        {t.create}
      </button>
      {open && <CreateGroupModal key={key} onClose={() => setOpen(false)} />}
    </>
  );
}

function CreateGroupModal({ onClose }: { onClose: () => void }) {
  // On success the server action sends the browser to the new group.
  const [state, action, pending] = useActionState(createGroup, {} as GroupFormState);
  return (
    <Modal
      open
      onClose={onClose}
      title={t.createTitle}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <button type="submit" form="group-form" className={`${ui.button} ${ui.primary}`} disabled={pending}>
            {pending ? en.form.saving : t.create}
          </button>
        </>
      }
    >
      <form id="group-form" className={ui.form} onSubmit={submitKeepingValues(action)} noValidate>
        <p>{t.createIntro}</p>
        {state.error && (
          <p className={ui.alert} role="alert">
            {state.error}
          </p>
        )}
        <GroupFields errors={state.fieldErrors} />
      </form>
    </Modal>
  );
}
