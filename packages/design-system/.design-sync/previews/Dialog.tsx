import {
  Button,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@howardism/design-system";

export const ClearReadingData = () => (
  <Dialog defaultOpen>
    <DialogTrigger render={<Button variant="outline" />}>
      Clear reading data
    </DialogTrigger>
    <DialogBackdrop />
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Clear reading data?</DialogTitle>
        <DialogDescription>
          This removes your saved shelf, reading progress on 12 articles and
          your recent searches from this browser. It cannot be undone.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <DialogClose render={<Button variant="destructive" />} value="confirm">
          Clear data
        </DialogClose>
      </DialogFooter>
      <DialogClose
        aria-label="Close"
        render={
          <Button
            className="absolute top-3 right-3"
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <span aria-hidden="true">×</span>
      </DialogClose>
    </DialogContent>
  </Dialog>
);
