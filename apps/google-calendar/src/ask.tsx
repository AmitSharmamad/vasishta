// The question before a change: this event or its whole series, whether the
// guests are emailed, and a delete, which can't be undone.
import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type Question = {
  title: string;
  about: string;
  ok: string;
  /** A repeating event: why one of the two can't be chosen, when it can't. */
  series: { notOne?: string; notAll?: string } | null;
  /** It has guests to tell. */
  guests: boolean;
};
export type Choice = { all: boolean; send: boolean };

/** Enter in a field saves, as a form's would. It is not a form: the window's sandbox stops one from being submitted. */
export const entered = (save: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  save();
};

export function Ask({ question, answer }: { question: Question; answer: (choice: Choice | null) => void }) {
  const { title, about, ok, series, guests } = question;
  const [all, setAll] = useState(!!series?.notOne);
  const [send, setSend] = useState(guests);
  const why = series?.notOne ?? series?.notAll;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : answer(null))}>
      <DialogContent className="gc-form" showCloseButton={false}>
        <div className="gc-sheet" onKeyDown={entered(() => answer({ all, send }))}>
          <div className="gc-body">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="gc-why gc-lines">{about}</DialogDescription>
            {series ? (
              <div role="radiogroup" aria-label="Which events">
                <label className="gc-check">
                  <Input type="radio" name="which" checked={!all} disabled={!!series.notOne} onChange={() => setAll(false)} />
                  This event
                </label>
                <label className="gc-check">
                  <Input type="radio" name="which" checked={all} disabled={!!series.notAll} onChange={() => setAll(true)} />
                  All events in the series
                </label>
              </div>
            ) : null}
            {why ? <p className="gc-why">{why}</p> : null}
            {guests ? (
              <label className="gc-check">
                <Checkbox checked={send} onCheckedChange={(on) => setSend(on === true)} />
                Tell guests by email
              </label>
            ) : null}
          </div>
          <div className="gc-end">
            <Button type="button" variant="ghost" className="gc-btn" onClick={() => answer(null)}>
              Cancel
            </Button>
            <Button type="button" className="gc-btn" onClick={() => answer({ all, send })}>
              {ok}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
