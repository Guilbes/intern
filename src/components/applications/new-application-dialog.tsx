"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ApplicationForm, type ResumeOption } from "./application-form";

export function NewApplicationDialog({ resumes }: { resumes: ResumeOption[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="primary">
          <Plus aria-hidden /> Add application
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Add an application"
        description="Track an internship you found anywhere, including ones this app did not discover."
        className="max-w-2xl"
      >
        <ApplicationForm
          resumes={resumes}
          onDone={(id) => {
            setOpen(false);
            router.push(`/applications/${id}`);
          }}
          footer={
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
