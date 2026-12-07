import type { ReactNode } from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { SectionHeading } from "./section-heading"

const CONTACT_EMAIL = "stemcenter@gannon.edu"

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: "Who can use the STEM Center scheduler?",
    a: "Gannon students looking for tutoring in STEM courses, along with STEM Center tutors and staff. Sign in with your Gannon Google account, or create an account with your email address.",
  },
  {
    q: "How do I book a session?",
    a: "After signing in, open the weekly schedule, choose your course, and pick an open slot with a tutor. The session is added to your bookings right away.",
  },
  {
    q: "How do I cancel a booking?",
    a: "Go to your bookings, find the session, and cancel it. Please cancel as early as you can so the time opens up for another student.",
  },
  {
    q: "Can other students see my sessions?",
    a: "No. Other people only see that a slot is “Booked”. The details of your session are visible to you and the relevant STEM Center staff.",
  },
  {
    q: "How do tutors set their availability?",
    a: "Tutors propose their weekly hours, an administrator reviews and may adjust them, the tutor confirms, and the administrator gives final approval. Tutors can also open or close extra on-call hours on their own.",
  },
  {
    q: "Where can I get help?",
    a: (
      <>
        Email the STEM Center at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary underline-offset-4 hover:underline">
          {CONTACT_EMAIL}
        </a>{" "}
        and someone from the team will help you out.
      </>
    ),
  },
]

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t bg-stone-50/70">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-24 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16 lg:px-8 lg:py-28">
        <SectionHeading
          id="faq-title"
          eyebrow="FAQ"
          title="Questions, answered."
          description="Can't find what you're looking for? Reach out to the STEM Center by email."
        />
        <Accordion type="single" collapsible className="w-full border-t">
          {FAQS.map((item, i) => (
            <AccordionItem key={item.q} value={`item-${i}`}>
              <AccordionTrigger className="rounded-sm py-5 text-left text-lg font-medium text-foreground hover:no-underline hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&>svg]:text-muted-foreground">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="pb-5 pr-8 text-base leading-relaxed text-stone-700">
                {item.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  )
}
