import { Shell } from "@/components/Shell";
import { ContactForm } from "../form";

export default function NewContactPage() {
  return (
    <Shell active="/contacts" title="Add a contact">
      <div className="max-w-2xl">
        <ContactForm />
      </div>
    </Shell>
  );
}
