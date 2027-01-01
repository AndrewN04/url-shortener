/**
 * GET /contact - The form that brings a message to the author's mailbox, through web3forms.com
 * Only go.a04.dev has it. The browser sends the form itself, so this server never sees a message.
 * How long Web3Forms keeps the messages is a setting there. Change it together with this page and the privacy policy.
 */
import { FORM_HOST, FORM_POLICY } from "../lib/headers.ts";
import { LINKEDIN_URL, formKey, htmlPage } from "../lib/html.ts";
import { keep } from "../lib/cdn.ts";
import { linkProblemPage } from "../lib/link-page.ts";

export function contactPage(): Response {
  const key = formKey();
  if (!key) return linkProblemPage("missing", { code: "contact" }); // the answer of every address that leads nowhere

  return htmlPage({
    path: "/contact",
    title: "Contact the owner of go.a04.dev",
    description: "A form that goes to the mailbox of the person who makes the links of go.a04.dev.",
    headers: { ...keep(), ...FORM_POLICY },
    main: `
<h1 class="write"><span class="wide">Write</span> <span class="snap">to me.</span></h1>
<div class="intro"><p>Did a link from here take you somewhere bad? Send me its address, so that I can switch it off. You can also ask what I have about you, ask me to delete it, or write about something else.</p></div>

<form class="kept letter" action="${FORM_HOST}/submit" method="post">
<div>
<label for="message">Your message</label>
<div>
<textarea id="message" name="message" rows="6" maxlength="5000" dir="auto" required aria-describedby="count"></textarea>
<p class="count" id="count" hidden></p>
</div>
</div>
<div>
<label for="email">Your email</label>
<div>
<input id="email" name="email" type="email" maxlength="254" autocomplete="email" aria-describedby="why">
<p id="why">Only if you want an answer.</p>
</div>
</div>
<div>
<strong class="time">Where it goes</strong>
<div>
<p>A service named Web3Forms checks your message for spam, brings it to my mailbox and keeps a copy for about 3&nbsp;months. In my mailbox it stays until I delete it. I use it only to answer you and to fix what you tell me about. The <a href="/privacy">privacy policy</a> says more.</p>
<p class="actions"><button class="button filled">Send</button> <output class="count"></output></p>
</div>
</div>
<input type="hidden" name="access_key" value="${key}">
<input type="hidden" name="subject" value="New message from go.a04.dev">
<input type="hidden" name="from_name" value="go.a04.dev">
<input type="checkbox" name="botcheck" hidden><!-- Only a bot ticks it, and Web3Forms throws that message away -->
</form>

<p class="note">You can also write to me <a href="${LINKEDIN_URL}">on LinkedIn</a>.</p>
`,
  });
}
