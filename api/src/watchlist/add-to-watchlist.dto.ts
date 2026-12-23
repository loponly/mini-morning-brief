import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

export class AddToWatchlistDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9]{1,20}$/, { message: 'symbol must be 1 to 20 letters or digits' })
  symbol!: string;
}
