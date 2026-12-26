import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { communityApi } from "../api/api";
import PageHeader from "../components/layout/PageHeader";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import PageSummaryCard from "../components/ui/PageSummaryCard";
import SectionSkeleton from "../components/ui/Skeleton";
import { useToast } from "../context/ToastContext";

export default function CommunityPage() {
  const { pushToast } = useToast();
  const [posts, setPosts] = useState<
    { id: string; athlete: string; role: string; content: string; metric: string; likes: number }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [postText, setPostText] = useState("");
  const postInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    async function loadCommunityPosts() {
      try {
        const response = await communityApi.list();
        setPosts(
          response.data.map((entry: { id: string; athlete: string; content: string; likes: number }) => ({
            id: entry.id,
            athlete: entry.athlete,
            role: "Athlete",
            content: entry.content,
            metric: "Community update",
            likes: entry.likes,
          }))
        );
      } catch (error) {
        if (!axios.isAxiosError(error)) {
          console.error(error);
        }
      } finally { setIsLoading(false); }
    }

    void loadCommunityPosts();
  }, []);

  async function handleShareProgress() {
    if (!postText.trim()) {
      pushToast("Write a short progress update before sharing.", "error");
      return;
    }

    const response = await communityApi.create({
      athleteId: "ath-1",
      athlete: "Jordan Lee",
      content: postText,
    });

    setPosts((current) => [
      {
        id: response.data.id,
        athlete: response.data.athlete,
        role: "Athlete",
        content: response.data.content,
        metric: "Community update",
        likes: response.data.likes,
      },
      ...current,
    ]);
    setPostText("");
    pushToast("Progress shared with the community.", "success");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Athlete community"
        title="Celebrate progress, follow athletes, and share the work behind your best performances."
        description="The community pilot is not open yet. Your private training, nutrition, sleep, and goal logs remain available from the dashboard."
        badge="Pilot closed"
      />

      {isLoading ? <SectionSkeleton label="Loading community" rows={2} /> : <PageSummaryCard
        eyebrow="Community overview"
        title="Progress is better together."
        description="See the work people are sharing, celebrate the useful details, and add your own update when there is something worth carrying forward."
        value={`${posts.length}`}
        valueLabel="shared updates"
        metrics={[
          { label: "Engagement", value: `${posts.reduce((total, post) => total + post.likes, 0)}`, detail: "Total likes in the feed" },
          { label: "Feed", value: posts.length > 0 ? "Active" : "Quiet", detail: posts.length > 0 ? "Updates are visible" : "No community posts yet" },
          { label: "Your next move", value: "Post", detail: "Share a win or lesson" },
          { label: "Access", value: "Pilot closed", detail: "Community access will open after a real user cohort is ready" },
        ]}
        action="Focus composer"
        onAction={() => postInputRef.current?.focus()}
      />}

      <section className="grid gap-6 xl:grid-cols-[1fr_0.78fr]">
        <Card className="editorial-card editorial-card--surface min-h-[480px]">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold text-app-text">Community feed</h3>
            <Button variant="ghost" type="button" onClick={handleShareProgress} disabled={!postText.trim()}>
              Share progress
            </Button>
          </div>
          <div className="mt-4">
            <Input ref={postInputRef} placeholder="Share a win, PR, or lesson from training..." value={postText} onChange={(event) => setPostText(event.target.value)} />
          </div>
          <div className="mt-5 grid gap-4">
            {isLoading ? <SectionSkeleton label="Loading community feed" /> : posts.length === 0 ? (
              <div className="rounded-3xl bg-app-surface-strong p-5 text-sm text-app-text-soft">
                Community sharing is paused while the pilot cohort is being prepared.
              </div>
            ) : (
              posts.map((post) => (
                <div key={post.id} className="rounded-3xl bg-app-surface-strong p-5">
                  <p className="text-sm text-app-text-soft">
                    {post.athlete} · {post.role}
                  </p>
                  <p className="mt-3 text-base leading-7 text-app-text">{post.content}</p>
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="font-semibold text-app-accent-strong">{post.metric}</span>
                    <span className="text-app-text-soft">{post.likes} likes</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="grid gap-6">
          <Card className="editorial-card editorial-card--surface">
            <p className="field-label">Community pulse</p>
            <h3 className="mt-2 text-xl font-semibold text-app-text">Your shared progress</h3>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="surface-tile"><p className="text-sm text-app-text-soft">Posts shared</p><p className="mt-2 text-2xl font-bold text-app-text">{isLoading ? "..." : posts.length}</p></div>
              <div className="surface-tile"><p className="text-sm text-app-text-soft">Community likes</p><p className="mt-2 text-2xl font-bold text-app-text">{isLoading ? "..." : posts.reduce((total, post) => total + post.likes, 0)}</p></div>
            </div>
            <Button type="button" variant="ghost" className="mt-4" onClick={() => postInputRef.current?.focus()}>
              Share a progress update
            </Button>
          </Card>

          <Card className="editorial-card editorial-card--surface">
            <p className="field-label">Latest highlight</p>
            <h3 className="mt-2 text-xl font-semibold text-app-text">Most liked update</h3>
            {isLoading ? <SectionSkeleton label="Loading community highlight" rows={1} /> : posts.length === 0 ? (
              <p className="mt-5 rounded-2xl border border-dashed border-app-border p-4 text-sm text-app-text-soft">Share the first update to create a community highlight.</p>
            ) : (
              <div className="mt-5 surface-tile">
                <p className="text-sm font-semibold text-app-text">{[...posts].sort((a, b) => b.likes - a.likes)[0].athlete}</p>
                <p className="mt-2 text-sm leading-6 text-app-text-soft">{[...posts].sort((a, b) => b.likes - a.likes)[0].content}</p>
                <p className="mt-3 text-xs font-semibold text-app-primary">{[...posts].sort((a, b) => b.likes - a.likes)[0].likes} likes</p>
              </div>
            )}
          </Card>
        </div>
      </section>
    </div>
  );
}
