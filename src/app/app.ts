import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Navbar } from './shared/components/navbar/navbar';
import { FeedbackDialog } from './shared/components/feedback-dialog/feedback-dialog';
import { FriendsSidebar } from './shared/components/friends-sidebar/friends-sidebar';
import { PartyTitlePicker } from './shared/components/party-title-picker/party-title-picker';
import { PartyInviteToast } from './shared/components/party-invite-toast/party-invite-toast';
import { PartyShareDialog } from './shared/components/party-share-dialog/party-share-dialog';
import { registerAndroidBackButton } from './shared/native/android-back-button';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navbar, FeedbackDialog, FriendsSidebar, PartyTitlePicker, PartyInviteToast, PartyShareDialog],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly title = signal('Xel If Tv');

  constructor() {
    registerAndroidBackButton();
  }
}

