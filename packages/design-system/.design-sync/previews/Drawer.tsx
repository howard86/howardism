import {
  Button,
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@howardism/design-system";

const links = ["Home", "Articles", "Questions", "Shelf"];

export const MobileNav = () => (
  <Drawer defaultOpen side="right">
    <DrawerTrigger
      data-appearance="editorial"
      render={<Button variant="outline" />}
    >
      Menu
    </DrawerTrigger>
    <DrawerBackdrop />
    <DrawerContent className="border-border h-full w-3/4 border-l sm:max-w-sm">
      <div className="flex flex-col gap-0.5 p-4">
        <DrawerTitle
          className="text-foreground text-base font-medium"
          data-appearance="editorial"
        >
          Howardism
        </DrawerTitle>
        <DrawerDescription
          className="text-muted-foreground text-sm"
          data-appearance="editorial"
        >
          Notes on AI agents, evals and context engineering.
        </DrawerDescription>
      </div>
      <nav aria-label="Site navigation" className="flex flex-col gap-1 px-4">
        {links.map((l) => (
          <a
            className="hover:bg-muted rounded-md px-3 py-2 text-sm font-medium"
            href="/"
            key={l}
          >
            {l}
          </a>
        ))}
      </nav>
      <DrawerClose
        aria-label="Close"
        data-appearance="editorial"
        render={
          <Button
            className="absolute top-3 right-3"
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <span aria-hidden="true">×</span>
      </DrawerClose>
    </DrawerContent>
  </Drawer>
);
