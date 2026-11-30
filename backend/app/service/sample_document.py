"""The built-in sample document: a small two-page English handbook for trying the app without a PDF of your own."""

from app.service.pdf_extraction_service import build_text_pdf

SAMPLE_FILENAME = "akkhara-sample.pdf"

SAMPLE_PAGES: list[str] = [
    (
        "Akkhara sample handbook\n\n"
        "Dependency injection is a design technique in which an object receives the other objects it "
        "depends on from the outside, instead of creating them itself. It keeps classes small, makes "
        "them easy to test, and lets you replace one implementation with another without changing the "
        "code that uses it.\n\n"
        "An interface defines a contract: a list of methods that every implementing class must provide. "
        "Code that depends on the interface does not need to know which class does the work, which is "
        "what makes dependency injection useful.\n\n"
        "Internal ticket code: every request that touches the build pipeline is tracked under the "
        "ticket code XQ-7731. Quote XQ-7731 in any message about the pipeline."
    ),
    (
        "Repairs and equipment\n\n"
        "Repairs to laptops, monitors and other office equipment must be approved by the IT desk before "
        "any money is spent. Send the IT desk a short description of the fault and a price quote. The "
        "IT desk replies within two working days.\n\n"
        "Repairs that were not approved by the IT desk are not reimbursed. Keep the receipt of every "
        "approved repair for the monthly equipment report."
    ),
]


async def build_sample_pdf() -> bytes:
    return await build_text_pdf(SAMPLE_PAGES)
