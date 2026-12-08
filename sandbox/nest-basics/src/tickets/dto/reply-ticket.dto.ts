import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

// Body for POST /tickets/:ticketNumber/replies
// Only the message comes from the client. The author (logged-in user)
// and the time (createdAt) are set by the server, so they can't be faked.
export class ReplyTicketDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'message cannot be only spaces' })
  @MaxLength(2000)
  message: string;
}
