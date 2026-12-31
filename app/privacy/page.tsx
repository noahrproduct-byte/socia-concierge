import Link from "next/link";
import LegalShell from "@/components/LegalShell";

export const metadata = { title: "Privacy Policy | SOCIA" };

// Required by TikTok, Meta and Google app review, and owed to users regardless.
// Plain-language on purpose: it describes what the app actually does today,
// checked against the code. Update the date whenever the substance changes.
export default function PrivacyPage() {
  return (
    <LegalShell>
      <h1>Privacy Policy</h1>
      <p className="legal-date">Last updated: December 31, 2026</p>

      <p>
        SOCIA (sociaos.com) is an AI social media strategist operated by SOCIA
        LLC, a Tennessee company. This policy describes what information SOCIA
        collects, why, who helps us process it, how long we keep it, and the
        choices you have. It is written to be read, not skimmed past.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <b>Account information</b>: your email address and password (stored
          hashed), or, if you sign in with Google, the name, email address and
          profile picture Google shares. We also keep your plan and, if you
          pay, your billing status (see Payments below).
        </li>
        <li>
          <b>Instagram</b>: when you connect an Instagram professional account,
          Meta gives us an access token and, with the permissions you approve
          (<code>instagram_business_basic</code>,{" "}
          <code>instagram_business_manage_insights</code>,{" "}
          <code>instagram_business_content_publish</code>,{" "}
          <code>instagram_business_manage_comments</code>), we read your
          profile, follower counts, your posts and their metrics and insights,
          and the comments on your posts. Once a day we keep the numbers of
          each Reel from its first 30 days, so SOCIA can read how a Reel grew
          and not only where it ended up. This includes collab posts you joined
          as a collaborator, with the posting account&apos;s username and the
          post&apos;s totals. For a post of yours that tests one of your
          experiments, on any connected account, we also keep its numbers from
          1, 3, 7 and 14 days after posting. We publish only posts you schedule, and reply to a
          comment only when you approve the reply or, if you turn on automatic
          replies for a brand, with a short reply to praise and to questions,
          answered only from the brand profile you entered or with an
          invitation to send a direct message.
        </li>
        <li>
          <b>Facebook Pages</b>: when you connect a Facebook Page, Meta gives us
          access tokens and, with the permissions you approve
          (<code>pages_show_list</code>, <code>pages_read_engagement</code>,{" "}
          <code>pages_read_user_content</code>, <code>pages_manage_posts</code>,{" "}
          <code>pages_manage_engagement</code>, <code>read_insights</code>,{" "}
          <code>instagram_basic</code>, <code>instagram_manage_insights</code>,{" "}
          <code>instagram_content_publish</code>, <code>instagram_manage_contents</code>,{" "}
          <code>business_management</code>),
          we read the Page&apos;s details, posts, engagement, insights and
          comments, look up other public Instagram business accounts for
          competitor research, and list Instagram&apos;s trending audio. We publish and reply only when you do, or when you turn on automatic replies. We keep your Facebook user token next to the Page token
          because Meta lets an Instagram post be deleted, and its trending audio
          be listed, only with it; we use it, and <code>instagram_manage_contents</code>,
          only to delete a post from the Instagram account linked to your Page
          when you ask SOCIA to, and with <code>instagram_content_publish</code> only
          to read the trending audio list.
        </li>
        <li>
          <b>YouTube</b>: when you connect your channel, Google gives us OAuth
          tokens and we read, with read-only permissions
          (<code>youtube.readonly</code>, <code>yt-analytics.readonly</code>),
          your channel details, your videos and your own YouTube analytics
          (views, watch time, subscriber changes and the age breakdown of your
          viewers), solely to show them back to you in SOCIA and base
          recommendations on them. When you connect we also ask for
          the <code>youtube</code> permission, and we use it only to upload a video
          you schedule, set its details, add it to a playlist you choose, and
          delete a video when you ask SOCIA to.
        </li>
        <li>
          <b>TikTok</b>: when you connect a TikTok account, TikTok gives us
          access tokens and, with the permissions you approve
          (<code>user.info.basic</code>, <code>user.info.profile</code>,{" "}
          <code>user.info.stats</code>, <code>video.list</code>,{" "}
          <code>video.upload</code>), we read your profile, follower and video
          counts, and your public videos and their counts, and send a video you
          schedule to your TikTok account. When direct posting is on, we also
          ask for <code>video.publish</code> to post a video you schedule.
        </li>
        <li>
          <b>Twitch</b>: when you connect Twitch for Live streams in the AI
          Clipper, Twitch gives us access tokens and, with the permissions you
          approve (<code>clips:edit</code>, <code>user:read:chat</code>,{" "}
          <code>editor:manage:clips</code>), SOCIA reads the chat of the live
          channels you choose to watch, as it arrives, and makes Twitch clips
          when chat spikes. SOCIA keeps only counts about the chat (how fast it
          ran, how many people, how much of it was reaction), never the
          messages or who sent them. It keeps each clip&apos;s Twitch link,
          picture and score; on a channel you own or edit, Twitch also lets
          SOCIA save the clip&apos;s video, which stays in your account until you
          remove the clip. Disconnecting Twitch deletes the tokens and stops
          every channel being watched.
        </li>
        <li>
          <b>Other accounts&apos; public information</b>: when you track
          competitors or explore your niche, SOCIA reads public profile and post
          information about other accounts through the platforms&apos; APIs and
          public web research, to compare it with yours. For Instagram, SOCIA
          asks through your own linked Facebook Page when you have one, and
          otherwise through SOCIA&apos;s own Instagram account. SOCIA suggests
          accounts it finds this way and adds one to your list only when you
          choose Track; when you choose Not for me, SOCIA remembers it and does
          not suggest it again. To show which accounts make videos the way you
          do, SOCIA sends a few recent Reel cover images from each account,
          and from your own account, to Anthropic, and keeps only the style
          it reads (for example animated) with your brand, refreshed weekly.
          When you connect an account, and then about once a week, SOCIA
          researches what goes viral in your niche the same way: it reads
          other accounts&apos; public Reels and Shorts (their captions, cover
          images and published numbers), sends the ones that took off to
          Anthropic to describe their format and on-screen text, and keeps a
          playbook of the patterns with links to those posts. Where the
          platform&apos;s API gives the video file, SOCIA also measures how each
          one is cut (its length, how often the shot changes and when the first
          cut comes) and keeps those numbers, with links to the posts, as your
          brand&apos;s editing patterns. Each new research run replaces the last
          playbook and patterns; cover images and video files are not kept.
          When you ask Help me make a video to research an idea, SOCIA keeps
          what it found privately with your brand, so asking again within a
          day is free: the matching posts&apos; links, creators, captions and
          numbers, the links the platforms gave to their cover images and
          video files, and the directions it wrote (not the words of your
          idea). Each new research keeps your brand&apos;s 8 most recent ideas
          at most and removes ones older than a day; deleting the brand removes
          them all.
          When SOCIA&apos;s editing knowledge is on for your account, SOCIA also
          keeps with your brand a short record of each public Instagram Reel
          that its niche research studies, that its trend watch watches for
          your niche, or that you start Make a video like this from: the
          Reel&apos;s link, when it was posted, its published numbers, how it is
          cut (measured on our server) and fixed descriptions of what a model
          saw in it, never the account&apos;s name, its caption or the words on
          screen. Research and trend watch records are replaced by the next
          research or trend watch run while the feature is on; a Reel you
          started from is removed after 30 days, unless SOCIA&apos;s research or
          trend watch already had a record of it, which then follows that
          record&apos;s rule; if the feature is turned off for your account, the
          records already kept stay until the brand is deleted, and deleting
          the brand removes them all. A history of changes to these records,
          including removed ones, is kept with your brand until the brand is
          deleted. To describe how a Reel&apos;s text and framing look, SOCIA may
          send a few still frames from its public video to Anthropic; that
          description is kept by SOCIA under the Reel&apos;s link, shared by every
          brand that studies it, holds nothing about any brand and is kept
          until SOCIA removes it; the frames are not kept.
          A reference video you add on My editing style (a public Instagram
          Reel or YouTube video) is kept as its platform, the video&apos;s id and
          its link, until you remove it or the brand is deleted. A Reel you add
          to your plan from Discover is kept with that plan as its link, the
          account that posted it, its opening structure, its published numbers
          and the link Instagram gave to its cover, never its caption. Neither
          is a copy of the video and neither is counted as what your brand
          does. Adding one sends nothing to Anthropic; when SOCIA writes a plan
          that uses a Discover reference, that reference&apos;s link, account,
          opening structure and numbers are sent to Anthropic with the rest of
          the plan&apos;s request.
        </li>
        <li>
          <b>Reading your own account</b>: when you set up a brand, and when
          you ask SOCIA to read your account again, it sends your bio, your
          recent captions, and the cover and a few frames from up to ten of
          your own Reels to Anthropic, to describe what the account is about
          and the kinds of video you post. SOCIA keeps that description, which
          you can change or remove in Settings; the images and frames are not
          kept.
        </li>
        <li>
          <b>Your video style</b>: on plans with animated videos, when you ask
          SOCIA to read your video style it downloads up to eight of your own
          Reels and up to six public Reels from the competitors you follow,
          measures their length, cuts and colours on our server, and sends a
          few frames from each to Anthropic to describe how your videos look
          and how theirs are built. It also listens to each Reel&apos;s sound
          on our server to tell whether someone is speaking and how low or
          high the voice is, so a voiceover can start from that kind of voice.
          Nobody is identified from a voice, and the sound is not sent to
          anyone. SOCIA keeps that description, those counts and links to the
          Reels, which you can change in Settings; the video files and frames
          are deleted as soon as they are measured.
        </li>
        <li>
          <b>My editing style</b>: where it is switched on for your account,
          when SOCIA studies a brand&apos;s videos it keeps a record of each of
          the brand&apos;s own videos it chose: the post&apos;s link and publish
          date, the platform&apos;s numbers for it and how it did against the
          brand&apos;s others, why it was chosen, what SOCIA measured in its file
          on our server, and a fingerprint of the file (not the file itself).
          These records stay until the brand is deleted, so later studies add to
          them; a video you take out stays on record but no longer counts.
          SOCIA also keeps the changes you make by hand to a cut (which setting,
          its value before and after, and when, with no person named) for as
          long as the cut exists, and which of the brand&apos;s preferences you
          set aside or chose, with who did it. Where the settings for it are
          on, SOCIA sends a few still frames of your own videos to Anthropic to
          describe how the text on screen, the framing, the editing and the
          colour look, and sends their sound to AssemblyAI to write down what is
          said, and that transcript to Anthropic to describe how the video is
          told. Those descriptions and transcripts are kept for you, shared by
          your brands, while the video is in one of your brands&apos; editing
          styles; the words on screen are not kept, and neither are the frames
          or the sound. Where you answer a finding made from them, your answer
          is kept with your preferences after the video has gone.
        </li>
        <li>
          <b>Invitations</b>: if you open SOCIA through someone&apos;s invite
          link, your browser keeps the link&apos;s code in a cookie for up to
          30 days. When you make an account, SOCIA records that this person
          invited you and whether you have connected a social account, so it
          can give you both the extra AI credits. You each see how many people
          signed up with your link, never who they are.
        </li>
        <li>
          <b>Comments on your posts</b>: for AI comment replies, we store the
          commenter&apos;s name or username, the comment and the post&apos;s
          caption, alongside the reply SOCIA suggests. Nothing is sent until you
          approve it.
        </li>
        <li>
          <b>Contacts</b>: if you use Contacts, SOCIA records the Instagram
          username of each person who comments on your own posts, how often
          they comment, the first words of each comment and when, plus the tags
          and notes you add. Nobody is messaged. If you publish a sign-up page,
          people who choose to fill it in give their email (and, if you ask,
          their Instagram name) and agree to hear from you; we store that, and
          when they agreed. Only you and your workspace&apos;s admins see your
          contacts.
        </li>
        <li>
          <b>Waitlist</b>: if you join the waitlist at sociaos.com/waitlist,
          we store your email address, when you joined, where the link you
          followed came from (for example Instagram, when the link says so),
          your place in the line, and when we sent your confirmation and
          launch emails. If you are one of the first 100, we also store your
          personal discount code; when you check out with the same email
          address, Stripe receives that code so it can apply your discount.
          We use it only to tell you when your access is ready and to give you
          your discount. You don&apos;t need an account to join.
        </li>
        <li>
          <b>Content you create or upload</b>: captions, drafts, notes, and the
          images and videos you schedule. In Content Studio, a video you
          analyze is read in your browser, which sends sampled frames for
          analysis; its sound is uploaded briefly for transcription. Clips you
          add to Build or Edit are uploaded to private storage so SOCIA can
          analyze them and you can edit them and use them again later. When you
          save a video you analyzed to your Calendar, SOCIA keeps a short
          record with that brand: the changes it recommended, which ones you
          applied and the opening and ending lines you chose, so it can show
          how the post did afterwards. It keeps the most recent twelve. When SOCIA
          makes a video for you, it also keeps a record of how it was made: your
          prompt, what was said in your clips, what SOCIA&apos;s AI was given and
          answered at each step, and how the cut changed. SOCIA&apos;s
          administrators can read that record to find and fix problems with
          videos. It holds no pictures, video or sound. If a YouTube channel is or
          was ever connected to your account, administrators are shown none of
          those words, and from then on the record keeps only how long each step
          took, what it cost and how the shots changed. SOCIA remembers that a channel was
          connected for this, until you delete your account. The exception is
          an account that belongs to an administrator, whose words only that
          administrator can read.
        </li>
        <li>
          <b>Brand and profile details you provide</b>: your niche, goals,
          location and brand settings, used to personalize analysis. If you
          add photos of your place, they are resized in your browser and sent
          to Anthropic once so SOCIA can describe the spots worth filming; the
          photos are not stored, only that written description, which you can
          remove in Settings at any time.
        </li>
        <li>
          <b>Teams and workspaces</b>: the people you invite, their roles, who
          made, marked ready, submitted, approved or published a post, and the
          plan videos handed to someone, with the day to film by and any note.
        </li>
        <li>
          <b>AI assistants you connect</b>: if you connect SOCIA to an AI
          assistant such as Claude or ChatGPT, we keep which assistant you
          connected, when, whether you let it post, and a log of its requests
          (what it asked for, the result and the time). If it gives SOCIA a
          link to an image or video for a post, we download that file once and
          store it like media you upload yourself.
        </li>
        <li>
          <b>Usage records</b>: product events such as viewing the pricing
          page, reaching a plan limit or upgrading, and how much AI processing
          each feature used, so we can set fair plan limits. Our hosting keeps
          server logs for operating and debugging the service.
        </li>
        <li>
          <b>Platform launch requests</b>: when you ask to be told when TikTok
          or Facebook connections open, we keep that choice with the email
          address you sign in with, only to send that one message. Stop it any
          time from the same button.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To analyze your accounts and generate scores, plans, captions, reply suggestions, alerts and summaries.</li>
        <li>To publish what you schedule, at the time you schedule it, and to reply to comments when you approve a reply or have turned on automatic replies.</li>
        <li>To delete a post from Instagram, Facebook or YouTube when you ask SOCIA to, and to keep a record of that deletion with the last numbers SOCIA measured for the post.</li>
        <li>To run teams, workspaces, approvals and billing.</li>
        <li>To operate, secure, debug and improve the product, and to prevent abuse.</li>
      </ul>
      <p>
        We do not sell your data, we do not share it for advertising, and we
        do not use it to advertise to you.
      </p>

      <h2>Who processes it for us</h2>
      <p>
        We share data only with the services that run SOCIA, and only what each
        needs:
      </p>
      <ul>
        <li><b>Supabase</b>: database, sign-in and file storage.</li>
        <li><b>Resend</b>: sends the waitlist emails (the one that confirms you joined, with your place in the line and any discount code, and the one that says SOCIA has launched), so it receives your email address and that information. Where Autopilot&apos;s emails are switched on, it also sends the account owner the Autopilot notices they chose to get, with each notice&apos;s title and text.</li>
        <li><b>Vercel</b>: hosting, server logs, and Vercel Web Analytics, which counts page views and visitors (the page, the referring site, country, device and browser type) without cookies and without identifying you.</li>
        <li>
          <b>Anthropic (Claude)</b>: SOCIA&apos;s analysis and writing. The
          material a feature needs (for example your posts and their metrics,
          captions, brand details, comments, video frames or transcripts) is
          sent to Anthropic to produce the result. Competitor research also uses
          Anthropic&apos;s web search. Under Anthropic&apos;s commercial terms,
          this data is not used to train its models.
        </li>
        <li>
          <b>OpenAI</b>: some steps of the video editor in Content Studio
          (planning the cut, checking it, and designing its text and graphics),
          when SOCIA runs them on OpenAI&apos;s models instead of Claude. Those
          steps send what they need: still frames and transcripts of the clips
          you upload and of the video being made, your request and what SOCIA
          noted about a reference video you chose, your brand
          details, the editing style SOCIA has learned from your videos, how
          your earlier posts did on the platforms you connected, and what SOCIA
          has learned works in your niche. No other SOCIA feature sends
          anything to OpenAI. OpenAI&apos;s terms say data sent through its API is not used
          to train its models unless the sender opts in, and SOCIA does not opt
          in; OpenAI keeps it for up to 30 days to watch for misuse.
        </li>
        <li>
          <b>AssemblyAI</b>: speech-to-text for videos you analyze, caption,
          build from or clip. For a video you analyze or caption, the audio file
          is deleted from our storage as soon as the transcript is back; for
          Build from Clips it is kept with the clip&apos;s footage and deleted
          with it; for the AI Clipper it is kept as described below; for My
          editing style, where it is switched on, the sound of your own videos
          is removed from our storage after each try.
        </li>
        <li>
          <b>ElevenLabs</b>: makes the original music tracks in a video&apos;s
          playlist. Only a description of how each track should sound (genre,
          mood, tempo, instruments, length) is sent; no video, voice or personal
          details; for a video made like a reference, that description comes from the reference&apos;s measured tempo and energy, never its audio. The tracks are stored privately in your music library until you remove them.
          It also reads out a video&apos;s voiceover: only the words of each
          line and the chosen stock voice are sent, never your footage or your
          own voice. The voiced lines are stored privately with the
          project&apos;s clips and deleted with them. For an animated video,
          its captions and ending are sent the same way; SOCIA does not keep
          that audio on its own, it goes to your browser and into the video
          you save.
        </li>
        <li>
          <b>Higgsfield</b>: draws storyboard pictures when you ask, and made
          the videos and images in AI Studio while it was open. The written
          description of the scene is sent, and for image to video the start
          image you uploaded. The finished file is copied into our storage;
          Higgsfield keeps its copy of the request&apos;s files for seven days.
        </li>
        <li>
          <b>Vizard</b>: cuts the short clips when you give the AI Clipper a
          YouTube link or a link to a video file. The link and your clip
          settings (language, clip lengths, how many clips, captions and
          headline on or off) are sent, and Vizard fetches the video from that
          link. A video you upload from your device is clipped by SOCIA itself.
          Only if SOCIA&apos;s own clipper is unavailable does an upload go to
          Vizard, as a private link to the file that works for 24 hours. What
          Vizard keeps is covered by its own terms.
        </li>
        <li>
          <b>Microlink</b>: takes a picture of a public web page when a video
          SOCIA makes shows that page, for example the home page of a company
          the video names. Only the page&apos;s address is sent.
        </li>
        <li>
          <b>Google&apos;s site icon service</b>: when a video SOCIA makes
          shows the logo of a company or product it names, the logo is fetched
          from Google by that company&apos;s web address. Only that address is
          sent.
        </li>
        <li>
          <b>Remotion</b>: the software that renders videos and still pictures
          in your browser. Each time one is rendered, your browser tells
          Remotion that a render happened: SOCIA&apos;s web address,
          SOCIA&apos;s licence key, whether it was a video or a still,
          whether it worked, and a random number for that render. The message
          holds nothing about you or the video; as with any service your
          browser contacts, Remotion sees your IP address and browser type.
        </li>
        <li>
          <b>Stripe and Link</b>: payments, sales tax and receipts.
        </li>
        <li>
          <b>Google Fonts</b>: Content Studio&apos;s video previews load a font
          from Google Fonts in your browser.
        </li>
        <li>
          <b>The platforms you connect</b> (Meta for Instagram and Facebook,
          Google for YouTube and Google sign-in, TikTok, Twitch): we exchange data with
          them only as described above. When you paste a TikTok or YouTube
          link into Content Studio, SOCIA asks that platform for the
          video&apos;s public title, creator and cover, whether or not you
          have connected it. A YouTube video you play inside SOCIA plays
          from YouTube in your browser.
        </li>
        <li>
          <b>AI assistants you connect</b>: when you connect an assistant, it
          can ask SOCIA for your workspace&apos;s analytics, and SOCIA answers
          it. If you turn on posting for it (on a paid plan), it can also ask
          SOCIA to create, schedule or publish posts to the accounts in the
          workspaces you shared, and SOCIA publishes them to Instagram or
          Facebook exactly as if you had used Create post. What the assistant
          does with your data is governed by its own terms. It never receives
          your platform access tokens, and you can turn off posting or
          disconnect it at any time in Settings, under AI Assistants.
        </li>
      </ul>
      <p>
        We may also disclose information when the law requires it, or as part
        of a merger or acquisition, subject to this policy.
      </p>

      <h2>Payments</h2>
      <p>
        Payments are handled by Stripe and Link. Your card details go to them,
        never to SOCIA. We keep your Stripe customer and subscription
        identifiers, your plan, the subscription status and its billing dates.
        Stripe&apos;s and Link&apos;s handling of your payment information is
        covered by their own privacy policies.
      </p>

      <h2>Where it lives</h2>
      <p>
        Data is stored with Supabase (database, sign-in and files) and the app
        is hosted on Vercel. Access tokens for connected platforms are stored
        server-side and never exposed to your browser, other users or AI
        assistants. Media you schedule is stored at an unlisted web address so
        the platform can fetch it when it publishes.
      </p>

      <h2>How we protect your data</h2>
      <p>
        We treat connected-account access tokens and the profile, content and
        analytics data we read on your behalf as sensitive, and protect them
        with the following mechanisms:
      </p>
      <ul>
        <li>
          <b>Encryption in transit</b>: all traffic between your browser, SOCIA
          and the platform APIs is encrypted with HTTPS/TLS.
        </li>
        <li>
          <b>Encryption at rest</b>: data, including access and refresh tokens,
          is stored in a managed PostgreSQL database (Supabase) that encrypts
          data at rest.
        </li>
        <li>
          <b>Access controls</b>: every record is scoped to your account and
          workspace with database row-level security, so no user can read
          another user&apos;s data, and team members see only the workspaces
          they were invited to. OAuth tokens are held server-side only and are
          never sent to the browser. Sign-in tokens for AI assistants are stored
          only as hashes. Access to production systems is limited to authorized
          personnel for operating and supporting the service.
        </li>
        <li>
          <b>Least privilege</b>: we request read-only permissions wherever a
          feature allows it (connecting YouTube asks for its publishing
          permission at the same time, so publishing works without a second
          step), and use a write permission only for an action you
          explicitly take, such as publishing a post you scheduled, sending a
          reply you approved, or the automatic replies you turned on.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account data, for as long as your account exists.</li>
        <li>
          A connected account&apos;s tokens, synced data and daily history, until
          you disconnect it (see below).
        </li>
        <li>
          Your experiments (the question, the versions and the result), for as
          long as your account exists. The numbers of their test posts go when
          you disconnect the account they were posted on.
        </li>
        <li>
          Clips you upload to Content Studio, with their frames and audio,
          until you delete them, their project or your account, so you can
          post them again or use them in a new video. Audio from a video you
          analyze or caption is deleted as soon as the transcript is back.
        </li>
        <li>
          What you ask Tell SOCIA to change on a video, in your own words, for
          each brand, for 120 days (older ones are deleted nightly), or until
          you delete the brand or your account. SOCIA checks the brand&apos;s next videos against it so
          you don&apos;t have to ask again, and says so in the video&apos;s notes.
          The suggestion buttons are not kept.
        </li>
        <li>
          The record of how SOCIA made a video, for 30 days (older ones are
          deleted nightly), or until you delete the video&apos;s project or your
          account.
        </li>
        <li>
          The written description SOCIA makes of a reference video, and the
          style it reads from a Reel&apos;s cover image, for 30 days and for your
          account only, so the same video is not analyzed again.
        </li>
        <li>Media you schedule, until you delete the post.</li>
        <li>
          Contacts, until you delete them. Contacts that came from Instagram
          comments are deleted when you disconnect that Instagram account;
          people who signed up on your page stay until you delete them or they
          ask you or us to remove them.
        </li>
        <li>
          A waitlist email address, until the waitlist closes, or sooner if
          you ask us to remove it.
        </li>
        <li>
          The record of a post you deleted from a platform through SOCIA (when,
          by whom, its link, the start of its caption and its last measured
          numbers), for as long as your account exists, so your results
          history stays complete.
        </li>
        <li>
          AI assistant sign-in tokens expire after an hour (renewal tokens
          after 30 days) and are removed within a week of expiring; the log of
          an assistant&apos;s requests is kept for 180 days.
        </li>
        <li>
          A long video you upload to the AI Clipper is kept for 14 days, so its
          clips can be made in your browser and cropped again, then deleted. Its
          transcript and the clips you make stay until you remove the job.
        </li>
        <li>
          Changing to a smaller plan never deletes your data: anything beyond
          the new plan is paused until you upgrade again or choose what to keep.
        </li>
        <li>
          After your account is deleted, SOCIA keeps anonymous cost records
          (what an AI feature cost SOCIA and when), with nothing that
          identifies your account, your brands or your content.
        </li>
      </ul>

      <h2>Deleting your data</h2>
      <p>
        Disconnecting a social account in Settings deletes its stored tokens,
        the synced profile and posts, and the daily history SOCIA recorded for
        that account. Removing SOCIA from your Instagram or Facebook settings
        triggers the same deletion automatically through Meta&apos;s deletion
        callback; see <Link href="/data-deletion">Data deletion</Link> for the
        steps and to check a confirmation code. To delete your SOCIA account and
        all associated data, email{" "}
        <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a>{" "}
        from the address you signed up with and we will remove it within 30
        days. Only the anonymous cost records described above stay.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>
          You can ask for a copy of your data, or ask us to correct or delete
          it, by emailing{" "}
          <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a>.
        </li>
        <li>
          You can disconnect any social account or AI assistant in Settings,
          and revoke SOCIA&apos;s access from the platform itself: for Google
          and YouTube at{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>
          , and in the apps and websites settings of Instagram, Facebook and
          TikTok.
        </li>
        <li>
          SOCIA uses cookies only to keep you signed in, to complete a
          connection with a platform, to remember for a year that you have
          seen the short intro film so it does not play again, from January 21,
          2027 to remember for 400 days after your latest visit when a
          first-visit offer started for you, so it is made only once, and to
          remember
          for up to 30 days the code of an invite link you opened. Your
          browser&apos;s storage holds display preferences. There are no advertising or analytics cookies:
          the page-view counts from Vercel Web Analytics don&apos;t use cookies.
        </li>
      </ul>

      <h2>Google user data and Limited Use</h2>
      <p>
        SOCIA&apos;s use and transfer of information received from Google APIs
        to any other app will adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. Specifically, data obtained
        from your connected YouTube channel is used only to provide and improve
        the analytics and recommendations you see in SOCIA. We do not sell it,
        we do not use it for advertising, and we do not use it to develop,
        improve or train generalized AI or machine-learning models; when it is
        sent to Anthropic to produce your analysis, Anthropic does not train on
        it, and when the video editor sends how your earlier videos did to
        OpenAI, OpenAI does not train on it either. We do not transfer it to others except as needed to provide these
        user-facing features, to comply with applicable law, or as part of a
        merger or acquisition, and humans do not read it except with your
        consent, for security purposes such as investigating abuse, or to comply
        with the law.
      </p>
      <p>
        SOCIA uses YouTube API Services. By connecting a YouTube channel you
        agree to the{" "}
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>
        , and Google&apos;s handling of your data is described in the{" "}
        <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>.
      </p>

      <h2>Third-party platforms</h2>
      <p>
        Your use of Instagram, Facebook, YouTube and TikTok through SOCIA is
        also governed by those platforms&apos; own terms and privacy policies.
        SOCIA accesses them only through their official APIs, and only with the
        permissions you grant on each platform&apos;s consent screen.
      </p>

      <h2>Children</h2>
      <p>
        SOCIA is not directed to children under 13, and we do not knowingly
        collect information from them. If you believe a child has given us
        information, email us and we will delete it.
      </p>

      <h2>Changes</h2>
      <p>
        If this policy changes materially, the date above changes with it and
        we will note it in the product.
      </p>

      <p>
        Questions:{" "}
        <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a>
        {" · "}
        <Link href="/terms">Terms of Service</Link>
      </p>
    </LegalShell>
  );
}
