// React 19 empties a <form action={...}> after the action runs. To keep what the
// person typed when there is an error (docs/DESIGN.md §7), submit by hand instead.
import { startTransition, type FormEvent } from "react";

export function submitKeepingValues(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  };
}
